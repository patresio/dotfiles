"""Plano e ativação reversível dos links do instalador existente, sem credenciais ou rede."""
import argparse
import datetime
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import uuid


def git(root, *args):
    return subprocess.check_output(["git", "-C", str(root), *args], stderr=subprocess.DEVNULL, env={**os.environ, "GIT_OPTIONAL_LOCKS": "0"}).decode().strip()


def _fingerprint_v1(path):
    """Algoritmo legado (manifests anteriores): não vê symlinks de diretório, links quebrados nem diretórios vazios."""
    if path.is_symlink():
        return "link:" + os.readlink(path)
    if path.is_file():
        return hashlib.sha256(path.read_bytes()).hexdigest()
    if path.is_dir():
        digest = hashlib.sha256()
        for p in sorted(path.rglob("*")):
            if p.is_file():
                digest.update(str(p.relative_to(path)).encode())
                digest.update(p.read_bytes())
        return digest.hexdigest()
    return "absent"


def fingerprint(path, version=2):
    """v2: tipo, caminho e destino textual de cada symlink (sem dereferenciar), diretórios vazios e conteúdo dos arquivos."""
    if version == 1:
        return _fingerprint_v1(path)
    if path.is_symlink():
        return "link:" + os.readlink(path)
    if path.is_file():
        return hashlib.sha256(path.read_bytes()).hexdigest()
    if path.is_dir():
        digest = hashlib.sha256()
        for root, dirs, files in os.walk(path, followlinks=False):
            for name in sorted(dirs + files):
                p = Path(root) / name
                rel = str(p.relative_to(path))
                if p.is_symlink():
                    digest.update(b"l:" + rel.encode() + b"->" + os.readlink(p).encode() + b"\0")
                elif p.is_dir():
                    digest.update(b"d:" + rel.encode() + b"\0")
                else:
                    digest.update(b"f:" + rel.encode() + b"\0")
                    digest.update(p.read_bytes())
        return digest.hexdigest()
    return "absent"


def effective_target(path):
    """Resolve existing parent symlinks while keeping the final link itself."""
    path = Path(path)
    return path.parent.resolve(strict=False) / path.name


def sibling_worktrees(root):
    """Outras worktrees do mesmo repositório: um destino que resolve para elas altera a fonte de outro checkout."""
    try:
        out = git(root, "worktree", "list", "--porcelain")
    except Exception:
        return []
    found = []
    for line in out.splitlines():
        if line.startswith("worktree "):
            other = Path(line[len("worktree "):]).resolve(strict=False)
            if other != Path(root).resolve(strict=False):
                found.append(other)
    return found


def within(path, parent):
    path, parent = Path(path), Path(parent)
    return path == parent or parent in path.parents


def resolved_source(path):
    path = Path(path)
    if not path.exists() and not path.is_symlink():
        raise RuntimeError(f"fonte ausente: {path}")
    resolved = path.resolve(strict=True)
    if not resolved.exists():
        raise RuntimeError(f"fonte simbólica quebrada: {path}")
    return resolved


def plan(root, home):
    entries = []

    def link(source, target):
        entries.append({"source": str(root / source), "target": str(home / target), "mode": "link"})

    def source_copy(source, target, exclude=(), links=None, copies=None):
        entries.append({"source": str(root / source), "target": str(home / target), "mode": "source-copy", "exclude": list(exclude), "links": links or {}, "copies": copies or {}})

    def source_file_copy(source, target):
        entries.append({"source": str(root / source), "target": str(home / target), "mode": "source-file-copy"})

    for p in sorted((root / "agents/skills").glob("*/SKILL.md")):
        for target in [".agents/skills", ".claude/skills"]:
            link(str(p.parent.relative_to(root)), f"{target}/{p.parent.name}")
    # Agentes (pi-subagents/herdsman) e prompts do Pi: parte do contrato de instalação, sem passo manual.
    for p in sorted((root / "agents/pi/agents").glob("*.md")):
        link(str(p.relative_to(root)), f".pi/agent/agents/{p.name}")
        link(str(p.relative_to(root)), f".agents/agents/{p.name}")  # definição canônica lida pelos adaptadores do Claude Code e do Codex
    # Adaptadores finos (agents-sync) no formato nativo de cada cliente: subagentes do Claude Code e papéis do Codex.
    for p in sorted((root / "agents/workspace/claude/agents").glob("*.md")):
        link(str(p.relative_to(root)), f".claude/agents/{p.name}")
    for p in sorted((root / "agents/workspace/codex/agents").glob("*.toml")):
        link(str(p.relative_to(root)), f".codex/agents/{p.name}")
    for name in ["jev-decide", "jev-run", "jev-registro", "team-delegate", "team-council", "crg-sync", "skills-check", "agents-sync", "mcp-sync", "worktree-lock", "workspace-install", "workspace-backup"]:
        link(f"agents/workspace/bin/{name}", f".local/bin/{name}")
    link("scripts/herdr-delegate", ".local/bin/herdr-delegate")  # executor único do lock de escritor; link (não cópia) para achar worktree-lock
    for source, target in [
        ("agents/workspace/AGENTS.md", ".codex/AGENTS.md"),
        ("agents/workspace/AGENTS.md", ".pi/agent/AGENTS.md"),
        ("agents/workspace/pi/APPEND_SYSTEM.md", ".pi/agent/APPEND_SYSTEM.md"),
        ("agents/pi/packages/nolo-default-yolo.ts", ".pi/agent/packages/nolo-default-yolo.ts"),
        ("agents/pi/keybindings.json", ".pi/agent/keybindings.json"),
    ]:
        link(source, target)
    # Pi updates lastChangelogVersion at runtime; keep its mutable settings outside Git.
    source_file_copy("agents/workspace/pi/settings.json", ".pi/agent/settings.json")
    source_copy("agents/workspace/pi/npm", ".pi/agent/npm")
    # Replace extensions/ as one entry; never write through its old directory symlink.
    # RTK is a private overlay installed separately below; copying the source
    # symlink here would collide with its destination during the same plan.
    # Compatibilidade de transição: links `lean-*` criados antes da renomeação para workspace-* são aposentados (com backup/rollback).
    for legacy in ["lean-install", "lean-backup"]:
        link_path = home / ".local/bin" / legacy
        if link_path.is_symlink() and "/agents/lean/bin/" in os.readlink(link_path):
            entries.append({"target": str(link_path), "mode": "retire"})
    # Aposentadoria: links do usuário que apontam para recursos canônicos (agentes, skills) que já não existem na fonte atual.
    # Só links; arquivo ou diretório real do usuário nunca é tocado. Link que continua válido e na fonte atual não entra aqui.
    kept = {".pi/agent/agents": {p.name for p in (root / "agents/pi/agents").glob("*.md")},
            ".agents/agents": {p.name for p in (root / "agents/pi/agents").glob("*.md")},
            ".claude/agents": {p.name for p in (root / "agents/workspace/claude/agents").glob("*.md")},
            ".codex/agents": {p.name for p in (root / "agents/workspace/codex/agents").glob("*.toml")},
            ".pi/agent/skills": {p.name for p in (root / "agents/skills").iterdir() if p.is_dir()},
            ".claude/skills": {p.name for p in (root / "agents/skills").iterdir() if p.is_dir()},
            ".agents/skills": {p.name for p in (root / "agents/skills").iterdir() if p.is_dir()}}
    canonical = ("/agents/pi/agents/", "/agents/skills/", "/agents/workspace/claude/skills/", "/agents/workspace/claude/agents/", "/agents/workspace/codex/agents/")
    for sub, names in kept.items():
        base = home / sub
        if not base.is_dir():
            continue
        for link_path in sorted(base.iterdir()):
            if not link_path.is_symlink() or link_path.name in names:
                continue
            if any(marker in os.readlink(link_path) for marker in canonical):
                entries.append({"target": str(link_path), "mode": "retire"})
    prompts = home / ".pi/agent/prompts"
    if prompts.is_symlink() and "/agents/pi/prompts" in os.readlink(prompts):
        entries.append({"target": str(prompts), "mode": "retire"})
    # Cópias de skills sincronizadas por outros apps (~/.agents/skills/synced/<id>/<nome>) com o nome de uma skill canônica
    # não carregam no Pi: ele respeita .ignore na pasta de skills e só avisaria a colisão. O skills-check já ignora synced/.
    canonical_skills = sorted(p.parent.name for p in (root / "agents/skills").glob("*/SKILL.md"))
    entries.append({"target": str(home / ".agents/skills/.ignore"), "mode": "instructions", "content":
                    "# Gerado por workspace-install. Não edite: cópias sincronizadas com nome de skill canônica.\n"
                    + "".join(f"synced/*/{name}/\n" for name in canonical_skills)})
    entries.append({"target": str(home / ".claude/CLAUDE.md"), "mode": "instructions", "content":
                    f"# Preferências globais\n\n@{root}/agents/workspace/AGENTS.md\n"})
    # Integrações geradas pelo Herdr e overrides RTK são estado privado, não fonte Git.
    extension_copies = {}
    for relative in [".pi/agent/extensions/pi-rtk-optimizer", ".pi/agent/extensions/herdr-agent-state.ts"]:
        private = home / relative
        if private.exists() or private.is_symlink():
            extension_copies[Path(relative).name] = str(private.resolve())
    # destructive-guard.ts é symlink na fonte; copytree(symlinks=False) o instala como arquivo real (verificado por `pi:destructive-guard` no doctor).
    source_copy("agents/workspace/pi/extensions", ".pi/agent/extensions",
                exclude=("workspace.ts", "pi-rtk-optimizer", "herdr-agent-state.ts"),
                links={"workspace.ts": str(root / "agents/workspace/pi/extensions/workspace.ts")}, copies=extension_copies)
    for e in entries:
        e["effectiveTarget"] = str(effective_target(Path(e["target"])))
        if e.get("source"):
            e["effectiveSource"] = str(resolved_source(Path(e["source"])))
        e["before"] = fingerprint(Path(e["target"]))
    return {"version": 1, "sourceRoot": str(root), "sourceHead": git(root, "rev-parse", "HEAD"),
            "dirty": bool(git(root, "status", "--porcelain")), "home": str(home), "entries": entries,
            "preserved": ["auth", "sessions", "models", ".codex/config.toml", ".codex/hooks.json", ".claude/settings.json", "plugins do host"]}


def write_manifest(backup, manifest):
    temporary = backup / f"manifest.{uuid.uuid4().hex}.tmp"
    temporary.write_text(json.dumps(manifest, indent=2) + "\n")
    temporary.chmod(0o600)
    os.replace(temporary, backup / "manifest.json")


def restore(manifest, backup, validate=True):
    fv = manifest.get("fingerprintVersion", 1)  # manifests anteriores usam o algoritmo legado
    for e in reversed(manifest["applied"]):
        target = Path(e["target"])
        prior = backup / "before" / str(e["slot"])
        if e["phase"] == "prepared":
            # A crash may occur before/after moving the old target or installing
            # the replacement. Fingerprints distinguish each recoverable state.
            if prior.exists() or prior.is_symlink():
                if target.exists() or target.is_symlink():
                    if fingerprint(target, fv) != e["after"]:
                        raise RuntimeError(f"destino mudou durante recuperação; preservado para inspeção: {target}")
            elif target.exists() or target.is_symlink():
                if fingerprint(target, fv) not in (e["before"], e["after"]):
                    raise RuntimeError(f"destino mudou durante recuperação; preservado para inspeção: {target}")
        if validate and e["phase"] == "applied" and fingerprint(target, fv) != e["after"]:
            raise RuntimeError(f"edição posterior preservada; rollback manual necessário: {target}")
    for e in reversed(manifest["applied"]):
        target = Path(e["target"])
        prior = backup / "before" / str(e["slot"])
        if e["phase"] == "prepared":
            has_prior = prior.exists() or prior.is_symlink()
            if target.exists() or target.is_symlink():
                current = fingerprint(target, fv)
                if current == e["after"]:
                    quarantine = backup / "deactivated" / str(e["slot"])
                    quarantine.parent.mkdir(parents=True, exist_ok=True)
                    target.rename(quarantine)
                elif current != e["before"]:
                    raise RuntimeError(f"destino mudou durante recuperação; preservado para inspeção: {target}")
            if has_prior:
                prior.rename(target)
            continue
        if target.exists() or target.is_symlink():
            quarantine = backup / "deactivated" / str(e["slot"])
            quarantine.parent.mkdir(parents=True, exist_ok=True)
            target.rename(quarantine)
        if prior.exists() or prior.is_symlink():
            prior.rename(target)


def prepare_operations(snapshot, backup):
    root = Path(snapshot["sourceRoot"]).resolve(strict=True)
    prepared, sources, destinations = [], [], []
    for index, original in enumerate(snapshot["entries"]):
        e = dict(original)
        target = effective_target(Path(e["target"]))
        if e.get("effectiveTarget") and target != Path(e["effectiveTarget"]):
            raise RuntimeError(f"caminho efetivo do destino mudou desde o plano: {e['target']}")
        e["target"] = str(target)
        e["skip"] = False
        entry_sources = []
        if e.get("source"):
            source = resolved_source(Path(e["source"]))
            if e.get("effectiveSource") and source != Path(e["effectiveSource"]):
                raise RuntimeError(f"caminho efetivo da fonte mudou desde o plano: {e['source']}")
            entry_sources.append(source)
            if source == target:
                if e["mode"] in ("link", "source-copy", "source-file-copy", "private-copy") and not e.get("links") and not e.get("copies"):
                    e["skip"] = True
                else:
                    raise RuntimeError(f"origem e destino efetivos coincidem: {source}")
            elif within(target, source) or within(source, target):
                raise RuntimeError(f"sobreposição entre origem e destino: {source} -> {target}")
            if e["mode"] == "link" and (target.exists() or target.is_symlink()) and target.is_symlink() and target.resolve(strict=False) == source:
                e["skip"] = True
        for relative, source_text in {**e.get("links", {}), **e.get("copies", {})}.items():
            source = resolved_source(Path(source_text))
            destination = effective_target(target / relative)
            entry_sources.append(source)
            # Preservar um arquivo privado que já está no lugar (cópia de si mesmo) é seguro: a cópia vai para o temporário
            # antes da troca do diretório. Sem isso, toda reativação falhava depois que o overlay virava arquivo real.
            preserved = e["mode"] == "source-copy" and relative in e.get("copies", {}) and source == destination
            if not preserved and (source == destination or within(destination, source) or within(source, destination)):
                raise RuntimeError(f"sobreposição em overlay interno: {source} -> {destination}")
        if not e["skip"] and within(target, root):
            raise RuntimeError(f"destino efetivo dentro do checkout de origem: {target}")
        if not e["skip"]:
            for other in sibling_worktrees(root):
                if within(target, other):
                    raise RuntimeError(f"destino efetivo dentro de outra worktree do mesmo repositório ({other}): {target}; ative a partir dessa worktree ou substitua o link legado do HOME")
        if fingerprint(target) != e["before"]:
            raise RuntimeError(f"destino mudou durante o plano: {target}")
        prepared.append(e)
        sources.extend((index, source) for source in entry_sources)
        destinations.append((index, target, e["skip"]))

    # An operation may not mutate any source belonging to another operation.
    for source_owner, source in sources:
        for target_owner, target, skip in destinations:
            if target_owner != source_owner and not skip and (within(target, source) or within(source, target)):
                raise RuntimeError(f"sobreposição entre fonte e destino do plano: {source} <-> {target}")
    active_targets = [target for _, target, skip in destinations if not skip]
    for i, target in enumerate(active_targets):
        if any(within(target, earlier) or within(earlier, target) for earlier in active_targets[:i]):
            raise RuntimeError(f"destinos sobrepostos no plano: {target}")

    backup = Path(backup).resolve(strict=False)
    if within(backup, root):
        raise RuntimeError(f"backup não pode ser criado dentro do checkout de origem: {backup}")
    if any(within(backup, target) or within(target, backup) for target in active_targets):
        raise RuntimeError(f"backup sobrepõe um destino gerenciado: {backup}")
    return prepared, backup


def doctor(root, home):
    """Read-only workspace health summary. Never calls JEV gate commands."""
    checks = []

    def add(name, ok, detail, category="install"):
        # category: install = defeito de instalação (FAIL); external-prereq = pré-requisito privado/externo ausente (WARN, ação do dono);
        # optional = componente opcional ausente (WARN, não crítico). Serviço indisponível e config inválida usam FAIL com o motivo no detail.
        status = "PASS" if ok else ("FAIL" if category == "install" else "WARN")
        checks.append({"check": name, "status": status, "category": category, "detail": detail})

    def executable(name, version_args=None):
        path = shutil.which(name)
        if not path:
            add(f"tool:{name}", False, "not found on PATH")
            return None
        resolved = Path(path).resolve()
        detail = str(resolved)
        if version_args:
            try:
                version = subprocess.run([path, *version_args], capture_output=True, text=True, timeout=8, check=False)
                first = (version.stdout or version.stderr).strip().splitlines()
                detail += f" ({first[0][:120]})" if first else " (version unavailable)"
                add(f"tool:{name}", version.returncode == 0, detail)
            except (OSError, subprocess.TimeoutExpired) as exc:
                add(f"tool:{name}", False, f"{detail} (version check failed: {type(exc).__name__})")
        else:
            add(f"tool:{name}", True, detail)
        return resolved

    head = git(root, "rev-parse", "HEAD")
    dirty = bool(git(root, "status", "--porcelain"))
    add("source", not dirty, f"{root} HEAD={head} git={'dirty' if dirty else 'clean'}")

    for name in ("git", "node", "python3", "sqlite3", "bwrap"):
        executable(name, ("--version",))
    for name in ("pi", "herdr", "jev-decide", "jev-run", "team-delegate"):
        path = executable(name)
        if name == "pi" and path:
            for parent in (path.parent, *path.parents):
                manifest = parent / "package.json"
                if manifest.is_file():
                    try:
                        version = json.loads(manifest.read_text()).get("version", "unknown")
                        checks[-1]["detail"] += f" (package {version})"
                    except (OSError, json.JSONDecodeError):
                        pass
                    break

    settings_path = home / ".pi/agent/settings.json"
    try:
        settings = json.loads(settings_path.read_text())
        provider, model = settings.get("defaultProvider"), settings.get("defaultModel")
        add("pi:config", provider == "9router" and model == "DEV", f"{settings_path}: defaultProvider={provider}, defaultModel={model}")
        extension_root = home / ".pi/agent/extensions"
        workspace = extension_root / "workspace.ts"
        add("pi:extensions", extension_root.is_dir() and workspace.exists(), f"configured directory and workspace extension present: {extension_root.is_dir() and workspace.exists()}")
        # O Pi abre em yolo `full` por padrão: o guard de operações destrutivas precisa estar instalado e idêntico à fonte.
        guard = extension_root / "destructive-guard.ts"
        guard_src = root / "agents/pi/extensions/destructive-guard.ts"
        guard_ok = guard.is_file() and guard_src.is_file() and guard.read_bytes() == guard_src.read_bytes()
        add("pi:destructive-guard", guard_ok, f"destructive-guard installed as a regular file identical to the versioned source: {guard_ok}")
        nolo = home / ".pi/agent/packages/nolo-default-yolo.ts"
        add("pi:nolo-package", nolo.is_file() and nolo.resolve() == (root / "agents/pi/packages/nolo-default-yolo.ts").resolve(), f"default-off Nolo package linked to versioned source: {nolo.is_file() and nolo.resolve() == (root / 'agents/pi/packages/nolo-default-yolo.ts').resolve()}")
        ext9 = home / ".pi/agent/npm/node_modules/pi-9router-ext/src/index.ts"
        patched = ext9.is_file() and "WORKSPACE_PATCH" in ext9.read_text(encoding="utf-8", errors="replace")
        add("pi:9router-discovery-patch", patched, f"pi-9router-ext carries the versioned discovery patch (agents/workspace/pi/patches): {patched}; apply with workspace-install --deps and activate")
        profiles = home / ".pi/agent/model-profiles.json"
        add("9router:profiles", profiles.is_file(), f"private model catalog {'present' if profiles.is_file() else 'missing (external prerequisite: provide ~/.pi/agent/model-profiles.json)'}; contents are not displayed", "external-prereq")
    except (OSError, json.JSONDecodeError) as exc:
        add("pi:config", False, f"unreadable or invalid settings ({type(exc).__name__})")

    herdr_config = home / ".config/herdr"
    add("herdr:config", herdr_config.is_dir(), f"configuration directory {'present' if herdr_config.is_dir() else 'missing (optional: Herdr is only needed for visible workers)'}", "optional")

    for name in ("jev-decide", "jev-run", "jev-registro", "team-delegate", "team-council", "workspace-install", "workspace-backup"):
        target = home / ".local/bin" / name
        expected = root / "agents/workspace/bin" / name
        ok = target.is_symlink() and target.resolve() == expected.resolve()
        add(f"runtime:{name}", ok, f"{target} -> {target.resolve() if target.exists() else 'missing'}")

    lock = root / "agents/workspace/orchestrator/package-lock.json"
    try:
        locked = json.loads(lock.read_text())["packages"]
        for package in ("@langchain/langgraph",):
            installed = root / "agents/workspace/orchestrator/node_modules" / package / "package.json"
            expected = locked[f"node_modules/{package}"]["version"]
            actual = json.loads(installed.read_text())["version"] if installed.is_file() else None
            add(f"langgraph:{package}", actual == expected, f"locked={expected}; installed={actual or 'missing'}")
    except (OSError, KeyError, json.JSONDecodeError) as exc:
        add("langgraph:lock", False, f"lockfile check failed ({type(exc).__name__})")

    try:
        pi_lock = json.loads((root / "agents/workspace/pi/npm/package-lock.json").read_text())["packages"]
        for package in pi_lock[""]["dependencies"]:
            expected = pi_lock[f"node_modules/{package}"]["version"]
            installed = home / ".pi/agent/npm/node_modules" / package / "package.json"
            actual = json.loads(installed.read_text())["version"] if installed.is_file() else None
            add(f"pi-package:{package}", actual == expected, f"locked={expected}; installed={actual or 'missing'}")
    except (OSError, KeyError, json.JSONDecodeError) as exc:
        add("pi-packages:lock", False, f"lockfile check failed ({type(exc).__name__})")

    broken = []
    for base in (home / ".pi/agent", home / ".local/bin", home / ".agents/skills", home / ".claude/skills"):
        if base.exists():
            for path in base.rglob("*"):
                if path.is_symlink() and not path.exists():
                    broken.append(str(path))
    add("symlinks", not broken, f"broken={len(broken)}" + (f"; {', '.join(broken[:8])}" if broken else ""))

    print(json.dumps({"readOnly": True, "sourceRoot": str(root), "home": str(home), "checks": checks,
                      "summary": {"passed": sum(c["status"] == "PASS" for c in checks), "failed": sum(c["status"] == "FAIL" for c in checks), "warnings": sum(c["status"] == "WARN" for c in checks)}}, indent=2))
    return 0 if all(c["status"] in ("PASS", "WARN") for c in checks) else 1


def activate(snapshot, backup):
    if snapshot["dirty"]:
        raise RuntimeError("origem tem WIP: valide e faça commit na branch de trabalho antes de ativar")
    operations, backup = prepare_operations(snapshot, backup)
    for e in operations:
        if e["skip"]:
            continue
        if e.get("target", "").endswith("/.pi/agent/npm"):
            try:
                packages = json.loads((Path(e["source"]) / "package-lock.json").read_text())["packages"]
                for name in packages[""]["dependencies"]:
                    expected = packages[f"node_modules/{name}"]["version"]
                    installed = Path(e["source"]) / "node_modules" / name / "package.json"
                    actual = json.loads(installed.read_text())["version"] if installed.is_file() else None
                    if actual != expected:
                        raise RuntimeError(f"dependência Pi ausente/divergente: {name} locked={expected} installed={actual or 'missing'}; execute workspace-install --deps")
            except (OSError, KeyError, json.JSONDecodeError) as exc:
                raise RuntimeError(f"lockfile/dependências Pi inválidas; execute workspace-install --deps ({type(exc).__name__})") from exc
    backup.mkdir(parents=True, mode=0o700, exist_ok=False)
    (backup / "before").mkdir(mode=0o700)
    manifest = {"snapshot": snapshot, "fingerprintVersion": 2, "applied": []}
    try:
        for slot, e in enumerate(operations):
            if e["skip"]:
                continue
            target = Path(e["target"])
            if fingerprint(target) != e["before"]:
                raise RuntimeError(f"destino mudou durante o plano: {target}")
            target.parent.mkdir(parents=True, exist_ok=True)
            temporary = target.with_name(target.name + ".activate-" + uuid.uuid4().hex)
            if e["mode"] == "retire":
                prior = backup / "before" / str(slot)
                operation = {"target": str(target), "slot": slot, "before": e["before"], "after": "absent", "phase": "prepared"}
                manifest["applied"].append(operation)
                write_manifest(backup, manifest)
                if target.exists() or target.is_symlink():
                    target.rename(prior)
                operation["phase"] = "applied"
                write_manifest(backup, manifest)
                continue
            if e["mode"] == "link":
                temporary.symlink_to(e["source"])
            elif e["mode"] == "source-copy":
                ignored = shutil.ignore_patterns(*e.get("exclude", []))
                shutil.copytree(e["source"], temporary, symlinks=False, ignore=ignored)
                for relative, source in e.get("links", {}).items():
                    link_target = temporary / relative
                    link_target.parent.mkdir(parents=True, exist_ok=True)
                    link_target.symlink_to(source)
                for relative, source in e.get("copies", {}).items():
                    copy_target = temporary / relative
                    copy_target.parent.mkdir(parents=True, exist_ok=True)
                    if Path(source).is_dir():
                        shutil.copytree(source, copy_target, symlinks=True)
                    else:
                        shutil.copy2(source, copy_target)
            elif e["mode"] == "source-file-copy":
                shutil.copy2(e["source"], temporary)
            elif e["mode"] == "private-copy":
                if Path(e["source"]).is_dir():
                    shutil.copytree(e["source"], temporary, symlinks=True)
                else:
                    shutil.copy2(e["source"], temporary)
            else:
                temporary.write_text(e["content"])
                temporary.chmod(0o600)
            prior = backup / "before" / str(slot)
            operation = {"target": str(target), "slot": slot, "before": e["before"], "after": fingerprint(temporary), "phase": "prepared"}
            manifest["applied"].append(operation)
            write_manifest(backup, manifest)
            if target.exists() or target.is_symlink():
                target.rename(prior)
            os.replace(temporary, target)
            operation["phase"] = "applied"
            # Directory entries may contain later managed private copies; keep
            # the rollback fingerprint aligned with the complete installed tree.
            for parent in manifest["applied"][:-1]:
                parent_path = Path(parent["target"])
                if parent_path in target.parents and parent_path.is_dir():
                    parent["after"] = fingerprint(parent_path)
            write_manifest(backup, manifest)
    except Exception:
        restore(manifest, backup, validate=False)
        raise
    return {"activated": snapshot["sourceRoot"], "head": snapshot["sourceHead"], "backup": str(backup), "linksAndFiles": len(manifest["applied"])}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--repo", type=Path, required=True)
    parser.add_argument("--pi-only", action="store_true")
    parser.add_argument("--plan", action="store_true")
    parser.add_argument("--activate", action="store_true")
    parser.add_argument("--rollback", type=Path)
    parser.add_argument("--doctor", action="store_true")
    parser.add_argument("--sessions-closed", action="store_true")
    parser.add_argument("--backup-dir", type=Path)
    args = parser.parse_args()
    root, home = args.repo.resolve(), Path.home().resolve()
    if args.doctor:
        raise SystemExit(doctor(root, home))
    def selected_plan():
        snapshot = plan(root, home)
        if args.pi_only:
            snapshot["entries"] = [e for e in snapshot["entries"] if e["target"].startswith(str(home / ".pi/agent") + "/")]
        return snapshot

    if args.plan:
        result = selected_plan()
    else:
        if not args.sessions_closed:
            raise RuntimeError("encerre as sessões antigas e informe --sessions-closed em um terminal independente")
        if args.rollback:
            manifest = json.loads((args.rollback / "manifest.json").read_text())
            if manifest["snapshot"]["home"] != str(home):
                raise RuntimeError("backup pertence a outro HOME")
            restore(manifest, args.rollback)
            result = {"restored": str(args.rollback)}
        elif args.activate:
            stamp = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%d-%H%M%S-") + uuid.uuid4().hex[:8]
            backup = args.backup_dir or home / ".local/state/agent-workspace/activation" / stamp
            result = activate(selected_plan(), backup)
        else:
            raise RuntimeError("informe --plan, --activate ou --rollback")
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        raise SystemExit(f"workspace-install: {exc}")
