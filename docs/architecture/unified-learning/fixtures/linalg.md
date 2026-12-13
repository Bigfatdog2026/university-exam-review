---
{"schema":1,"course":"linalg","chapter":"matrices","id":"part-29","title":"含参矩阵的秩","prerequisites":[],"tags":["矩阵","秩"]}
---
<!-- block:rule -->
初等行变换保持秩。行阶梯形的非零行数就是秩。
<!-- block:model -->
一行能由其他行线性表示时，它没有提供新的独立方向。
<!-- block:example -->
怎样判断 $\begin{pmatrix}1&1\\1&t\end{pmatrix}$ 的第二行是否提供了新方向？
<!-- block:reasoning -->
做 $R_2\leftarrow R_2-R_1$，观察第二行的 $t-1$ 是否为零。
<!-- block:warning -->
除以含参式前先讨论它等于零的情形。
