# Installing S.T.R.U.T.

The installers are attached to each run of the Build workflow on the Actions page of this repository. See the [README](../README.md) for the link.

## Opening the installers

You need to be signed in to GitHub to download them. Each one arrives as a `.zip`, so unzip it first.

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

Install the `.deb` or `.rpm` with your package manager. Or make the `.AppImage` executable and run it.

## Building an installer yourself

You need the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your system. To build an installer for the system you are on, into `src-tauri/target/release/bundle/`:

```bash
npm run tauri build
```
