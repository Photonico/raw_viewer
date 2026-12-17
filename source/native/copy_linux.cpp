#include <gtk/gtk.h>
#include <cstdio>
#include <string>

static void provide(GtkClipboard*, GtkSelectionData* selection, guint format, gpointer data) {
    const std::string uri(static_cast<const char*>(data));
    const auto content = format == 0 ? uri + "\r\n" :
                         format == 1 ? "copy\n" + uri :
                         format == 2 ? "0" : uri;
    gtk_selection_data_set(selection, gtk_selection_data_get_target(selection), 8,
                           reinterpret_cast<const guchar*>(content.data()), content.size());
}

int main(int argc, char** argv) {
    if (argc != 3 || !gtk_init_check(nullptr, nullptr)) return 1;
    char uris[] = "text/uri-list", gnome[] = "x-special/gnome-copied-files";
    char kde[] = "application/x-kde-cutselection", code[] = "code/file-list";
    GtkTargetEntry targets[] = {{uris, 0, 0}, {gnome, 0, 1}, {kde, 0, 2}, {code, 0, 3}};
    GtkClipboard* board = gtk_clipboard_get(GDK_SELECTION_CLIPBOARD);
    // The selection owner must stay alive on desktops without a clipboard manager.
    auto clear = [](GtkClipboard*, gpointer) { gtk_main_quit(); };
    if (!gtk_clipboard_set_with_data(board, targets, G_N_ELEMENTS(targets), provide, clear, argv[2]))
        return 1;
    std::puts("OK");
    std::fclose(stdout);
    gtk_main();
    return 0;
}
