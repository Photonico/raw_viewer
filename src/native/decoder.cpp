#include <libraw/libraw.h>
#include <cstdio>
#include <iostream>
#include <memory>
#include <string>
#include <ctime>
#ifdef _WIN32
#include <fcntl.h>
#include <io.h>
#endif

// One JSON header line, then exactly width * height RGB triples.
template<size_t N> std::string quote(const char (&text)[N]) {
    std::string s = "\"";
    for (unsigned char c : text) {
        if (!c) break;
        if (c < 32) continue;
        if (c == '"' || c == '\\') s += '\\';
        s += c;
    }
    return s + '"';
}

void check(int error) {
    if (error) throw std::runtime_error(libraw_strerror(error));
}

#ifdef _WIN32
int wmain(int argc, wchar_t** argv) try {
    _setmode(_fileno(stdout), _O_BINARY);
#else
int main(int argc, char** argv) try {
#endif
    if (argc != 2) return 2;
    LibRaw raw;
    auto& d = raw.imgdata;
    d.params.use_camera_wb = 1;
    d.params.output_bps = 8;
    d.params.output_color = 1;
    d.params.gamm[0] = 1.0 / 2.4;
    d.params.gamm[1] = 12.92;
    check(raw.open_file(argv[1]));
    if (d.idata.filters == 9) d.params.user_qual = 0;
    check(raw.unpack());
    check(raw.dcraw_process());
    int error = 0;
    std::unique_ptr<libraw_processed_image_t, decltype(&LibRaw::dcraw_clear_mem)>
        image(raw.dcraw_make_mem_image(&error), LibRaw::dcraw_clear_mem);
    check(error);
    if (!image || image->colors != 3 || image->bits != 8 ||
        image->data_size != size_t(image->width) * image->height * 3)
        throw std::runtime_error("Unsupported pixel layout");
    char date[32]{};
    if (d.other.timestamp)
        if (auto tm = std::localtime(&d.other.timestamp))
            std::strftime(date, sizeof date, "%Y-%m-%d %H:%M:%S", tm);
    std::cout << "{\"width\":" << image->width << ",\"height\":" << image->height
              << ",\"Make\":" << quote(d.idata.make) << ",\"Model\":" << quote(d.idata.model)
              << ",\"LensModel\":" << quote(d.lens.Lens) << ",\"ISO\":" << d.other.iso_speed
              << ",\"FNumber\":" << d.other.aperture << ",\"ExposureTime\":" << d.other.shutter
              << ",\"FocalLength\":" << d.other.focal_len << ",\"DateTimeOriginal\":" << quote(date)
              << "}\n";
    std::cout.write(reinterpret_cast<char*>(image->data), image->data_size);
    return std::cout ? 0 : 1;
} catch (const std::exception& e) {
    std::cerr << e.what();
    return 1;
} catch (...) {
    std::cerr << "RAW decoding failed";
    return 1;
}
