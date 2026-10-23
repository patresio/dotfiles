# Display — notebook híbrido Intel + NVIDIA com monitor no HDMI

Acer com Intel UHD (tela do notebook, `card1`) + GTX 1650 Mobile (HDMI, `card0`).
O monitor externo (AOC 27G4) fica na NVIDIA; o compositor desenhava na Intel e
copiava cada quadro para a NVIDIA, e essa cópia gerava artefatos ao ligar o
monitor e na tela de login.

| Arquivo | Onde vai | O que faz |
|---|---|---|
| `niri-debug.kdl` | bloco `debug {}` de `~/.config/niri/config.kdl` | `wait-for-frame-completion-before-queueing`: a NVIDIA só recebe o quadro pronto |
| `90-kwin-hdmi-fix.conf` | `~/.config/environment.d/` | Plasma: KWin desenha na NVIDIA (`KWIN_DRM_DEVICES=card0:card1`) |
| `zz-wayland-greeter.conf` | `/etc/sddm.conf.d/` (root) | Login (SDDM) no KWin/Wayland em vez do Xorg (PRIME reverso), também na NVIDIA |

`card0`/`card1` são os números do kernel (confira com
`for c in /sys/class/drm/card[0-9]; do echo $c $(cat $c/device/vendor); done`:
`0x10de` = NVIDIA, `0x8086` = Intel).

**Se o login não abrir:** `Ctrl+Alt+F3`, entre no TTY e rode
`sudo rm /etc/sddm.conf.d/zz-wayland-greeter.conf && sudo systemctl restart sddm`.

Quando o niri passar da 26.04, testar `disable-10bit-output` (bug conhecido
Intel + NVIDIA) no lugar do bloco atual.
