# Restic — Nitro 5

Configuração de backup local do Nitro 5 para `/backup/restic`.

## Arquivos incluídos

- scripts de backup e manutenção;
- unidades e timers do systemd;
- regras de exclusão do Restic.

## Arquivos deliberadamente não versionados

- `~/.config/restic/password`
- `~/.config/restic/restic.env`

Esses arquivos contêm configuração sensível e devem ser recriados manualmente.

## Instalação

```bash
sudo install -m 0755 \
  scripts/restic-nitro5-backup \
  /usr/local/sbin/restic-nitro5-backup

sudo install -m 0755 \
  scripts/restic-nitro5-maintenance \
  /usr/local/sbin/restic-nitro5-maintenance

sudo install -m 0644 systemd/* \
  /etc/systemd/system/

install -d -m 0700 ~/.config/restic

install -m 0600 \
  config/excludes.txt \
  ~/.config/restic/excludes.txt

sudo systemctl daemon-reload

sudo systemctl enable --now \
  restic-nitro5-backup.timer \
  restic-nitro5-maintenance.timer
Agendamentos
backup diário: 20:00;
manutenção semanal: domingo às 03:00.
Retenção
1 snapshot mais recente;
7 diários;
4 semanais;
6 mensais.
