#import <AppKit/AppKit.h>
#include <cstdio>

int main(int argc, char** argv) {
    @autoreleasepool {
        if (argc != 3) return 2;
        NSString* path = [NSString stringWithUTF8String:argv[1]];
        NSURL* url = [NSURL fileURLWithPath:path];
        NSPasteboard* board = [NSPasteboard generalPasteboard];
        [board clearContents];
        if (![board writeObjects:@[url]]) return 1;

        // VS Code Explorer uses a legacy pasteboard type, not a file UTI.
        NSData* uri = [[NSString stringWithUTF8String:argv[2]] dataUsingEncoding:NSUTF8StringEncoding];
        [board addTypes:@[@"code/file-list"] owner:nil];
        [board setData:uri forType:@"code/file-list"];
        std::puts("OK");
    }
    return 0;
}
