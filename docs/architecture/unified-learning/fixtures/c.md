---
{"schema":1,"course":"c","chapter":"arrays","id":"array-offset","title":"数组下标与指针偏移","prerequisites":[],"tags":["指针","数组"]}
---
<!-- block:rule -->
在有效范围内，`p[i]` 与 `*(p+i)` 表示同一个元素。
<!-- block:model -->
数组对象 `a` 有三个连续的 int 元素。下标是偏移量，`p` 指向中间元素。

| 下标 | 0 | 1 | 2 |
| --- | --- | --- | --- |
| 值 | 2 | 5 | 8 |
| 地址 | a | p | a+2 |
<!-- block:example -->
```c
#include <stdio.h>
int main(void) {
    int a[] = {2, 5, 8};
    int *p = a + 1;
    printf("%d", p[1]);
    return 0;
}
```
<!-- block:reasoning -->
标准输入为空。`p+1` 指向 `a[2]`，所以标准输出为 `8`，没有换行。
<!-- block:warning -->
`p+2` 可以表示数组尾后地址。读取 `p[2]` 会解引用尾后指针，行为未定义。
