---
{"schema":1,"course":"calculus","chapter":"integral-calculus","id":"riemann-integral","title":"用黎曼和识别定积分","prerequisites":[],"tags":["极限","定积分"]}
---
<!-- block:rule -->
若 $g$ 在 $[0,1]$ 连续，则 $\frac1n\sum_{k=1}^n g(k/n)$ 趋于 $\int_0^1g(x)\,dx$。
<!-- block:model -->
把单位区间等分成 $n$ 段。第 $k$ 个矩形宽 $1/n$，高度在右端点 $x_k=k/n$ 处读取。
<!-- block:example -->
怎样把 $\sum_{k=1}^{n}\frac{n}{n^2+k^2}$ 写成矩形面积之和？
<!-- block:reasoning -->
分子分母同除以 $n^2$。一项变成 $\frac1n\frac{1}{1+(k/n)^2}$，所以 $g(x)=1/(1+x^2)$。
<!-- block:warning -->
提取宽度后再确定高度，尤其要核对分子是 $n$ 还是 $k$。
