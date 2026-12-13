//! Local public-sample checker and worked C traces. Never executes student code.
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Case {
    expected: String,
    stdout: String,
    status: i32,
}

#[derive(Serialize, Debug)]
pub struct Verdict {
    passed: bool,
    first_line: Option<usize>,
}

fn normalize(output: &str) -> String {
    // A single final line ending is optional. Spaces, alignment and empty lines matter.
    let normalized = output.replace("\r\n", "\n");
    normalized.strip_suffix('\n').unwrap_or(&normalized).into()
}

pub fn check(case: Case) -> Verdict {
    let expected = normalize(&case.expected);
    let actual = normalize(&case.stdout);
    let first_line = (expected != actual).then(|| {
        1 + expected
            .split('\n')
            .zip(actual.split('\n'))
            .take_while(|(a, b)| a == b)
            .count()
    });
    Verdict {
        passed: case.status == 0 && first_line.is_none(),
        first_line,
    }
}

// These snapshots describe fixed programs. They are independent of editor contents.
pub fn trace(name: &str) -> Result<Value, &'static str> {
    let mut frames = Vec::new();
    let code = match name {
        "loop" => {
            let mut sum = 0;
            frames.push(json!([1, ["sum = 0"], "先把累加器清零。"]));
            for i in 1..=3 {
                frames.push(json!([
                    2,
                    [format!("i = {i}"), format!("sum = {sum}")],
                    "循环条件成立，进入循环体。"
                ]));
                let previous = sum;
                sum += i;
                frames.push(json!([
                    3,
                    [format!("i = {i}"), format!("sum = {sum}")],
                    format!("把 {previous} + {i} 写回 sum，然后 i 自增。")
                ]));
            }
            frames.push(json!([
                5,
                ["i = 4", "sum = 6"],
                "4 > 3，循环结束，输出 6。"
            ]));
            "int i, sum = 0;\nfor (i = 1; i <= 3; ++i) {\n    sum += i;\n}\nprintf(\"%d\", sum);"
        }
        "pointer" => {
            let mut values = [3, 5, 8];
            let mut show = |line: usize, a: [i32; 3], pos: usize, why: &str| {
                let cells: Vec<_> = a
                    .iter()
                    .enumerate()
                    .map(|(i, v)| format!("{}a[{i}] = {v}", if i == pos { "p → " } else { "" }))
                    .collect();
                frames.push(json!([line, cells, why]));
            };
            show(2, values, 0, "数组名在此转换成首元素地址，p 指向 a[0]。");
            show(
                3,
                values,
                1,
                "p 前进一个 int，指向 a[1]。数组内容保持原值。",
            );
            values[1] += values[0];
            show(
                4,
                values,
                1,
                "*p 和 a[1] 指同一个对象。把 5 + 3 写回这个位置。",
            );
            show(
                5,
                values,
                1,
                "再次解引用得到 8。这里用下标标识位置，不假设机器地址。",
            );
            "int a[] = {3, 5, 8};\nint *p = a;\n++p;\n*p += a[0];\nprintf(\"%d\", *p);"
        }
        "recursion" => {
            let mut stack = Vec::new();
            for (a, b) in [(48, 18), (18, 12), (12, 6), (6, 0)] {
                stack.push(format!("gcd({a}, {b})"));
                if b == 0 {
                    frames.push(json!([2, stack, "第二个参数为 0，返回 6。"]));
                } else {
                    frames.push(json!([
                        3,
                        stack,
                        format!("{a} % {b} = {}。当前调用等待下一层返回。", a % b)
                    ]));
                }
            }
            while stack.len() > 1 {
                stack.pop();
                frames.push(json!([3, stack, "上一层收到返回值 6，继续向调用方返回。"]));
            }
            frames.push(json!([
                6,
                ["result = 6"],
                "所有 gcd 调用均已返回，结果为 6。"
            ]));
            "int gcd(int a, int b) {\n    if (b == 0) return a;\n    return gcd(b, a % b);\n}\nint main(void) {\n    int result = gcd(48, 18);\n    return 0;\n}"
        }
        _ => return Err("Unknown trace"),
    };
    Ok(json!({"code":code,"frames":frames}))
}

#[cfg(test)]
mod tests {
    use super::*;
    fn run(out: &str, status: i32) -> Verdict {
        check(Case {
            expected: " a\nb ".into(),
            stdout: out.into(),
            status,
        })
    }
    #[test]
    fn preserve_alignment_and_detect_errors() {
        assert!(run(" a\r\nb \r\n", 0).passed);
        assert!(!run(" a\nb ", 1).passed);
        assert_eq!(run("a\nb ", 0).first_line, Some(1));
        assert_eq!(run(" a\nb", 0).first_line, Some(2));
        assert_eq!(run(" a\nb \n\n", 0).first_line, Some(3));
    }
    #[test]
    fn trace_positions_are_in_bounds() {
        for name in ["loop", "pointer", "recursion"] {
            let trace = trace(name).unwrap();
            let lines = trace["code"].as_str().unwrap().lines().count() as u64;
            for f in trace["frames"].as_array().unwrap() {
                assert!((1..=lines).contains(&f[0].as_u64().unwrap()));
            }
        }
    }
}
