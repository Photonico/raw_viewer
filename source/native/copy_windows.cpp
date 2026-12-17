#include <windows.h>
#include <shlobj.h>
#include <cstdio>
#include <cstring>
#include <string>

// SetClipboardData takes ownership of the movable block on success.
static bool put(UINT format, const void* data, size_t size) {
    if (!format) return false;
    HGLOBAL block = GlobalAlloc(GMEM_MOVEABLE, size);
    if (!block) return false;
    if (void* dest = GlobalLock(block)) {
        std::memcpy(dest, data, size);
        GlobalUnlock(block);
        if (SetClipboardData(format, block)) return true;
    }
    GlobalFree(block);
    return false;
}

int wmain(int argc, wchar_t** argv) {
    if (argc != 3) return 2;
    // CF_HDROP contains the absolute UTF-16 path with a second NUL terminator.
    const std::wstring path(argv[1]), encoded(argv[2]);
    const std::string uri(encoded.begin(), encoded.end());
    DROPFILES header{};
    header.pFiles = sizeof(header);
    header.fWide = TRUE;
    std::string drop(sizeof(header) + (path.size() + 2) * sizeof(wchar_t), '\0');
    std::memcpy(drop.data(), &header, sizeof(header));
    std::memcpy(drop.data() + sizeof(header), path.data(), path.size() * sizeof(wchar_t));
    HWND owner = CreateWindowExW(0, L"STATIC", L"", 0, 0, 0, 0, 0, HWND_MESSAGE,
                                 nullptr, GetModuleHandleW(nullptr), nullptr);
    if (!owner) return 1;
    bool ok = false;
    for (int retry = 0; retry < 10; ++retry) {
        if (!OpenClipboard(owner)) { Sleep(20); continue; }
        ok = EmptyClipboard() && put(CF_HDROP, drop.data(), drop.size());
        if (ok) {
            const DWORD copy = DROPEFFECT_COPY;
            put(RegisterClipboardFormatW(L"Preferred DropEffect"), &copy, sizeof(copy));
            put(RegisterClipboardFormatW(L"code/file-list"), uri.data(), uri.size());
        }
        CloseClipboard();
        break;
    }
    DestroyWindow(owner);
    if (!ok) return 1;
    std::puts("OK");
    return 0;
}
