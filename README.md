# Pi IPTV for Samsung Tizen TV

Native Samsung Tizen TV web app port of [`andreytsar/pi-iptv`](https://github.com/andreytsar/pi-iptv), using hardware-accelerated `webapis.avplay` HLS playback and full Samsung TV remote navigation.

![Pi IPTV for Samsung Tizen TV](docs/screenshot.png)

## Features
- **Hardware HLS Playback (`webapis.avplay`):** Plays public `.m3u8` streams directly without browser CORS limits and supports `#EXTVLCOPT:http-user-agent`.
- **Auto-Updating Playlist:** Boots immediately from the bundled `playlist.m3u` and refreshes from `andreytsar/pi-iptv` on GitHub in the background.
- **TV Remote Controls:**
  - `↑` / `↓`: Browse channels (or `CH+` / `CH-` to zap in fullscreen)
  - `←` / `→`: Switch language/category filters (or `←` to hide guide into fullscreen)
  - `OK / Enter`: Watch selected channel / toggle guide
  - `Play / Pause`: Pause or resume stream
  - `Back`: Open guide, or press `Back` twice to exit

## Signing & Installing on TV

1. Generate your Samsung Author + Distributor certificates once for your TV's DUID (`<YOUR_TV_DUID>`):
   ```bash
   tizen-cert
   ```
   Certificates are saved under `~/SamsungCertificate/<profile-name>/`.

2. Build, sign, and deploy to the TV (set `TV_IP=<TV_IP>` if your TV is not at `10.0.0.2`):
   ```bash
   TV_IP=<TV_IP> ./build.sh deploy \
     ~/SamsungCertificate/<profile>/author.p12 \
     ~/SamsungCertificate/<profile>/distributor.p12 \
     "<password>" \
     ~/SamsungCertificate/<profile>/device-profile.xml
   ```
