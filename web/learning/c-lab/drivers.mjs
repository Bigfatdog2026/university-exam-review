// The four exercises provide a function, not an entire translation unit.
const driver=(prototype,body)=>`#include <stdio.h>
${prototype};

int main(void) {
    ${body}
    return 0;
}`;
export const drivers={
  'exercise-factor-digits':driver('int factor_score(int n)',`int n;
    if (scanf("%d", &n) == 1) printf("%d\\n", factor_score(n));`),
  'exercise-extract-average':driver('int above_mean(const int values[], int n, int out[])',`int n, a[1000], out[1000];
    if (scanf("%d", &n) != 1 || n < 1 || n > 1000) return 1;
    for (int i = 0; i < n; ++i) if (scanf("%d", &a[i]) != 1) return 1;
    int count = above_mean(a, n, out);
    if (count < 0 || count > n) return 1;
    if (!count) puts("EMPTY");
    for (int j = 0; j < count; ++j) printf("%s%d", j ? " " : "", out[j]);`),
  'exercise-compact-string':driver('void keep_first(char s[])',`char s[16001] = {0};
    scanf("%16000s", s);
    keep_first(s);
    puts(s);`),
  'exercise-closest-ceiling':driver('int best_score(const int base[], int n, int flexible, int limit)',`int n, flexible, limit, base[16000];
    if (scanf("%d%d%d", &n, &flexible, &limit) != 3 || n < 1 || n > 16000) return 1;
    for (int i = 0; i < n; ++i) if (scanf("%d", &base[i]) != 1) return 1;
    printf("%d\\n", best_score(base, n, flexible, limit));`)
};
