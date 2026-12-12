#include <cuda_runtime.h>
#include <cmath>

constexpr int buckets = 65536;

__device__ inline unsigned bucket(int x, int y, int z) {
    return ((x * 73856093u) ^ (y * 19349663u) ^ (z * 83492791u)) & (buckets - 1);
}

__device__ inline int3 cell(float3 p, float width) {
    return make_int3(__float2int_rd(p.x / width), __float2int_rd(p.y / width),
                     __float2int_rd(p.z / width));
}

__global__ void build(const float3* ref, int m, float width, int* head, int* next) {
    int j = blockIdx.x * blockDim.x + threadIdx.x;
    if (j >= m) return;
    int3 v = cell(ref[j], width);
    next[j] = atomicExch(head + bucket(v.x, v.y, v.z), j);
}

__global__ void query(const float3* points, const float3* ref, int n, float width,
                      const int* head, const int* next, float* out) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i >= n) return;
    float3 p = points[i];
    int3 v = cell(p, width);
    float best = INFINITY;
    for (int dx = -1; dx <= 1; ++dx) {
        for (int dy = -1; dy <= 1; ++dy) {
            for (int dz = -1; dz <= 1; ++dz) {
                unsigned key = bucket(v.x + dx, v.y + dy, v.z + dz);
                for (int j = head[key]; j >= 0; j = next[j]) {
                    float3 q = ref[j];
                    float a = q.x - p.x, b = q.y - p.y, c = q.z - p.z;
                    best = fminf(best, a*a + b*b + c*c);
                }
            }
        }
    }
    out[i] = best <= width*width ? sqrtf(best) : INFINITY;
}

extern "C" int nearest(const float3* points, const float3* ref, int n, int m, float width,
                       int* head, int* next, float* out, cudaStream_t stream) {
    auto status = cudaMemsetAsync(head, 0xff, buckets*sizeof(int), stream);
    if (status != cudaSuccess) return status;
    build<<<(m+255)/256, 256, 0, stream>>>(ref, m, width, head, next);
    status = cudaGetLastError();
    if (status != cudaSuccess) return status;
    query<<<(n+255)/256, 256, 0, stream>>>(points, ref, n, width, head, next, out);
    return cudaGetLastError();
}
