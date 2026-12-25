#include "facedetectcnn.h"
#include <cstdio>
#include <cstdlib>
#include <vector>
// Fixed-size raw BGR frames, one JSON result per frame. No image decoder or network.
int main(int argc, char **argv) {
    if (argc != 3) return 2;
    const int width = std::atoi(argv[1]), height = std::atoi(argv[2]);
    if (width < 16 || height < 16 || width > 1920 || height > 1080) return 2;
    std::vector<unsigned char> image(size_t(width) * height * 3);
    std::vector<unsigned char> result(FACEDETECTION_RESULT_BUFFER_SIZE);
    while (true) {
        size_t count = std::fread(image.data(), 1, image.size(), stdin);
        if (!count) return 0;
        if (count != image.size()) return 3;
        int *faces = facedetect_cnn(result.data(), image.data(), width, height, width * 3);
        if (!faces) return 4;
        std::printf("[");
        for (int i = 0; i < faces[0]; i++) {
            short *p = reinterpret_cast<short *>(result.data() + 4) + FACEDETECTION_RESULT_STRIDE_SHORTS * i;
            std::printf("%s[%d,%d,%d,%d,%d]", i ? "," : "", p[1], p[2], p[3], p[4], p[0]);
        }
        std::printf("]\n");
        std::fflush(stdout);
    }
}
