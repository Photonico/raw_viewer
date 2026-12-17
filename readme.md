# RAW Photo Viewer

Open camera RAW files, DNG, JPEG and PNG at full resolution in VS Code on macOS, Windows and Linux. **Photo Info** in the Secondary Side Bar follows the active photo and displays available EXIF fields.

The Activity Bar and editor are labeled **RAW Viewer**.

## Sidebar settings

Select **RAW Viewer** in the Activity Bar. Each checkbox takes effect immediately. All five are on by default.

| Setting | When checked |
| --- | --- |
| Fit to Window | Fit the photo to the editor on open. |
| Show EXIF Automatically | Reveal Photo Info when you open a photo. |
| Browse RAW Separately | Skip exported images when browsing RAW files and vice versa. |
| Confirm Move to Trash | Ask before moving the current file to the Trash. |
| Advance After Trash | Open the next photo, or the previous one at the end of the folder. |

Uncheck **Confirm Move to Trash** to send a photo to the Trash immediately with Delete. This preference applies across workspaces. If the Trash is unavailable, RAW Viewer stops and reports the error.

## Controls

| Action | Shortcut |
| --- | --- |
| Zoom around the pointer | Ctrl + wheel or ⌘ + wheel on Mac |
| Pan | Arrow keys or drag |
| Fit to window | 0 |
| Actual size | 1 |
| Previous or next photo | Page Up or Page Down |
| Copy the image or original RAW file | Ctrl + C or ⌘ + C on Mac |
| Move the current file to Trash | Delete |

On compact Mac keyboards, use Fn + ↑ and Fn + ↓ for paging. The Mac Delete key works without Fn. Trash is limited to local files. Only the displayed file is affected.

## Copying photos

With the preview focused, press the copy shortcut or right-click the photo.

- **Copy Image** copies the full image at its original dimensions, even when zoomed or panned. Paste it into a document, chat or image editor. This works for PNG, JPEG, WebP, GIF and BMP.
- **Copy File** copies the original local RAW or DNG file. Paste it into a folder to keep the original filename, metadata and camera data.

## Formats

- Camera RAW files include ARW, CR2, CR3, NEF, RAF, DNG and 3FR. Support depends on the camera and compression mode.
- Other supported files include JPEG, PNG, WebP, GIF and BMP.

Paging uses natural filename order within the current folder. If another extension already owns a format, use **Reopen Editor With…** and select **RAW Viewer**.

RAW Viewer uses the camera white balance and produces an 8-bit sRGB preview. Photos are processed locally. Decoded RAW pixels are cached in memory up to 256 MiB. EXIF availability varies by file.

## Build

Use VS Code 1.151 or later, Node.js 22 or later, CMake 3.24 or later and a C++17 compiler. Linux builds also require pkg-config and the GTK 3 development files (`libgtk-3-dev` on Ubuntu). Run these commands on each target system with a matching Node.js architecture.

```sh
npm ci
npm run build
npm run package
```

The first build fetches the pinned LibRaw release. Press F5 to run the development extension or use **Extensions: Install from VSIX…** with the package under `release/`.

## Third-party components

[LibRaw 0.22.2 source](https://www.libraw.org/data/LibRaw-0.22.2.tar.gz) is built unmodified under CDDL 1.0. The package includes its copyright and license files under `dist/bin/`. [exifr](https://github.com/MikeKovarik/exifr) is bundled under the MIT license.
