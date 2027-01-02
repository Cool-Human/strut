# Installing S.T.R.U.T.

Download an installer from the [Releases page](https://github.com/Cool-Human/strut/releases). Or use the [web version](https://cool-human.github.io/strut/), which needs no installing.

Newer builds that are not released yet are attached to each run of the [Build workflow](https://github.com/Cool-Human/strut/actions/workflows/build.yml), under **Artifacts**. You need to be signed in to GitHub to download those, and each one arrives as a `.zip`.

## Opening the installers

The installers are not signed with a paid certificate, so Windows and macOS do not know who made them and will warn you. Only continue if you downloaded them from this repository.

**Windows**

1. Run the `.exe` or the `.msi`. Either one works.
2. If you see "Windows protected your PC", choose **More info**, then **Run anyway**.

If there is no **Run anyway** button, your Windows settings block unsigned apps completely. This can happen with Smart App Control on Windows 11, or on a school or work computer. Use the web version instead.

**macOS**

1. Open the `.dmg` and drag STRUT into Applications.
2. Open STRUT. macOS says it cannot check the app. Close that message.
3. Go to **System Settings > Privacy & Security**, scroll down to **Security**, and choose **Open Anyway**. The button is there for about an hour after step 2.
4. Enter your password. After this, STRUT opens normally.

**Linux**

These are for 64-bit Intel and AMD computers.

- **Ubuntu, Debian and Linux Mint:** install the `.deb`. Change the version to the one you downloaded:

```bash
sudo apt install ./STRUT_0.3.0_amd64.deb
```

- **Fedora:** install the `.rpm`:

```bash
sudo dnf install ./STRUT-0.3.0-1.x86_64.rpm
```

- **Any other:** make the `.AppImage` executable, then run it:

```bash
chmod +x STRUT_0.3.0_amd64.AppImage
```

```bash
./STRUT_0.3.0_amd64.AppImage
```

## Building an installer yourself

You need the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your system. To build an installer for the system you are on, into `src-tauri/target/release/bundle/`:

```bash
npm run tauri build
```
