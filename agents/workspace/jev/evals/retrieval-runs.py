#!/usr/bin/env python3
"""Execuções reais A/B/C no Claude Code (claude -p), sobre o gabarito retrieval-tasks.json.

A = fluxo atual (JEV_RETRIEVAL=off): o LLM busca sozinho.
B = recuperação determinística (JEV_RETRIEVAL=det): trechos entregues pelo hook, sem JEV na seleção.
C = determinística + seleção do JEV (JEV_RETRIEVAL=jev).
Modelo, esforço, ferramentas e worktree fixos; ordem das estratégias alternada por tarefa/repetição.
Uso: retrieval-runs.py --repo DIR --reps N --budget-usd X [--tasks T1,T2] [--strategies A,B,C] --out arq.json
"""
import argparse, json, os, re, subprocess, sys, time, glob
from pathlib import Path

HERE = Path(__file__).resolve().parent
ENVMAP = {"A": "off", "B": "det", "C": "jev"}
MODEL = "claude-sonnet-5-5"
EFFORT = "medium"
TOOLS = "Read,Grep,Glob,Skill,Bash(rg:*),Bash(git grep:*),Bash(cat:*),Bash(sed:*),Bash(head:*),Bash(tail:*),Bash(wc:*),Bash(ls:*),Bash(jev-decide retrieve:*),Bash(~/dotfiles/agents/workspace/bin/jev-decide retrieve:*)"
NO_TOOLS = "Edit,Write,NotebookEdit,Agent"
STATE = Path(os.path.expanduser("~/.claude/state/jev-decisions"))

def norm(s): return re.sub(r"\s+", " ", s)

def run_one(repo, task, strat, rep, budget, timeout):
    env = dict(os.environ, JEV_RETRIEVAL=ENVMAP[strat], JEV_CRG_SYNC="0")
    cmd = ["claude", "-p", task["prompt"], "--model", MODEL, "--effort", EFFORT,
           "--output-format", "stream-json", "--verbose", "--max-budget-usd", str(budget),
           "--allowedTools", TOOLS, "--disallowedTools", NO_TOOLS, "--permission-mode", "dontAsk",
           "--strict-mcp-config", "--mcp-config", '{"mcpServers":{}}']
    t0 = time.time()
    p = subprocess.run(cmd, cwd=repo, env=env, capture_output=True, text=True, timeout=timeout, stdin=subprocess.DEVNULL)
    wall = time.time() - t0
    return p.stdout, p.stderr[-400:], wall

def analyse(stdout, task, strat, repo, wall):
    evs = []
    for l in stdout.splitlines():
        try: evs.append(json.loads(l))
        except Exception: pass
    res = next((e for e in reversed(evs) if e.get("type") == "result"), {})
    sid = res.get("session_id") or next((e.get("session_id") for e in evs if e.get("session_id")), "")
    calls, outputs, reads_docs = {}, [], []
    uses = {}
    for e in evs:
        m = e.get("message") or {}
        if e.get("type") == "assistant":
            for b in m.get("content") or []:
                if isinstance(b, dict) and b.get("type") == "tool_use":
                    calls[b["name"]] = calls.get(b["name"], 0) + 1
                    uses[b["id"]] = (b["name"], b.get("input", {}))
        if e.get("type") == "user":
            for b in (m.get("content") if isinstance(m.get("content"), list) else []):
                if isinstance(b, dict) and b.get("type") == "tool_result":
                    c = b.get("content"); txt = c if isinstance(c, str) else "".join(x.get("text", "") for x in c if isinstance(x, dict))
                    name, inp = uses.get(b.get("tool_use_id"), ("?", {}))
                    outputs.append((name, inp, txt))
    # contexto que o agente VIU: resultados de ferramentas + o que o hook entregou
    seen = " ".join(norm(t) for _, _, t in outputs)
    hook_ctx = ""
    for e in evs:
        s = json.dumps(e, ensure_ascii=False)
        if "JEV CONTEXT RETRIEVAL" in s and e.get("type") in ("system", "user", "attachment"):
            hook_ctx += " " + s
    hook_ctx = hook_ctx.replace("\\n", " ").replace('\\"', '"')
    text = res.get("result") or ""
    # eventos de telemetria desta sessão
    ev = []
    if (STATE / "events.jsonl").exists():
        for l in open(STATE / "events.jsonl", encoding="utf-8"):
            if sid and sid in l:
                try: ev.append(json.loads(l))
                except Exception: pass
    ret = [e for e in ev if e.get("event") == "retrieval"]
    delivered_ids = [d["id"] for r in ret for d in r.get("delivered", [])]
    delivered_text = ""
    for did in delivered_ids:
        m = re.match(r"(.+)#L(\d+)-(\d+)$", did)
        if m:
            try: delivered_text += " " + norm("\n".join(Path(repo, m[1]).read_text(encoding="utf-8").split("\n")[int(m[2])-1:int(m[3])]))
            except Exception: pass
    doc_avail = []
    for f in task["docFacts"]:
        a = norm(f["anchor"])
        via = "mandatory" if f.get("mandatory") else ("delivered" if a in delivered_text else ("read" if a in seen else None))
        doc_avail.append({"id": f["id"], "via": via})
    ans = []
    for f in task["answerFacts"]:
        ans.append({"id": f["id"], "kind": f["kind"], "ok": bool(re.search(f["regex"], text, re.I | re.S))})
    trap = task.get("staleTrap")
    stale_bad = bool(trap and re.search(trap["badRegex"], text, re.I))
    doc_reads = [(n, i) for n, i, _ in outputs if (n == "Read" and re.search(r"/(docs|second-brain)/|AGENTS\.md", str(i.get("file_path", "")))) or (n == "Bash" and re.search(r"(docs/|second-brain/|AGENTS\.md)", str(i.get("command", ""))))]
    redundant = 0
    for n, i in doc_reads:
        tgt = str(i.get("file_path", "")) + " " + str(i.get("command", ""))
        if any(d.split("#")[0] in tgt for d in delivered_ids): redundant += 1
    u = res.get("usage") or {}
    inp, cc, cr, out = (u.get("input_tokens", 0), u.get("cache_creation_input_tokens", 0), u.get("cache_read_input_tokens", 0), u.get("output_tokens", 0))
    dec_usage = sum(((e.get("usage") or {}).get("input", 0) + (e.get("usage") or {}).get("output", 0)) for e in ev if e.get("event") == "decision")
    return {
        "task": task["id"], "strategy": strat, "session": sid, "isError": res.get("is_error"), "stop": res.get("subtype"),
        "turns": res.get("num_turns"), "costUsd": res.get("total_cost_usd"), "durationMs": res.get("duration_ms"), "wallS": round(wall, 1),
        "llmInput": inp, "llmCacheCreate": cc, "llmCacheRead": cr, "llmOutput": out, "llmInputTotal": inp + cc + cr,
        "generativeCalls": res.get("num_turns"),
        "toolCalls": calls, "toolCallsTotal": sum(calls.values()), "docReads": len(doc_reads), "redundantDocReadsAfterDelivery": redundant,
        "deliveredChunks": len(delivered_ids), "deliveredChars": sum(r.get("deliveredChars", 0) for r in ret),
        "jevRetrieval": {"calls": sum(r.get("jevCalls", 0) for r in ret), "input": sum(r.get("jevInputTokens", 0) for r in ret), "output": sum(r.get("jevOutputTokens", 0) for r in ret), "ms": max([r.get("jevLatencyMs", 0) for r in ret] or [0]), "retrievalMs": sum(r.get("totalMs", 0) for r in ret)},
        "jevAllDecisionsTokens": dec_usage,
        "docFacts": doc_avail, "docAvailable": f"{sum(1 for d in doc_avail if d['via'])}/{len(doc_avail)}",
        "answerFacts": ans, "answerScore": f"{sum(1 for a in ans if a['ok'])}/{len(ans)}",
        "answerDoc": f"{sum(1 for a in ans if a['ok'] and a['kind']=='doc')}/{sum(1 for a in ans if a['kind']=='doc')}",
        "answerCode": f"{sum(1 for a in ans if a['ok'] and a['kind']=='code')}/{sum(1 for a in ans if a['kind']=='code')}",
        "staleCitedAsCurrent": stale_bad, "answer": text,
    }

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo", required=True); ap.add_argument("--reps", type=int, default=1)
    ap.add_argument("--budget-usd", type=float, default=1.5); ap.add_argument("--total-budget-usd", type=float, default=15)
    ap.add_argument("--tasks"); ap.add_argument("--strategies", default="A,B,C"); ap.add_argument("--timeout", type=int, default=900)
    ap.add_argument("--out", required=True)
    ap.add_argument("--spec", default=str(HERE / "retrieval-tasks.json"))
    a = ap.parse_args()
    spec = json.load(open(a.spec, encoding="utf-8"))
    tasks = [t for t in spec["tasks"] if not a.tasks or t["id"].split("-")[0] in a.tasks.split(",")]
    strategies = a.strategies.split(",")
    rows, spent, k = [], 0.0, 0
    for r in range(a.reps):
        for ti, t in enumerate(tasks):
            order = strategies[(ti + r) % len(strategies):] + strategies[:(ti + r) % len(strategies)]  # rodízio da ordem
            for s in order:
                if spent >= a.total_budget_usd:
                    print("ORÇAMENTO TOTAL ATINGIDO; interrompendo", file=sys.stderr); break
                out, err, wall = run_one(a.repo, t, s, r, a.budget_usd, a.timeout)
                row = analyse(out, t, s, a.repo, wall); row["rep"] = r; row["order"] = k; k += 1
                spent += row.get("costUsd") or 0
                rows.append(row)
                print(f"[{k}] {t['id']} {s} rep{r}: ans {row['answerScore']} (doc {row['answerDoc']} code {row['answerCode']}) docAvail {row['docAvailable']} llmIn {row['llmInputTotal']} turns {row['turns']} tools {row['toolCallsTotal']} cost ${row['costUsd']} {row['wallS']}s stale={row['staleCitedAsCurrent']} err={row['isError']} {err[:80] if row['isError'] else ''}", flush=True)
                json.dump({"model": MODEL, "effort": EFFORT, "base": spec["base"], "spentUsd": round(spent, 4), "rows": rows}, open(a.out, "w"), ensure_ascii=False, indent=1)
    print(f"gasto total ${spent:.3f}")

main()
