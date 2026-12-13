//! Pure reducer. Accept outcomes only after the server grades a submission
//! or explicitly records a self-assessment. Call once per committed event.
use crate::{Mastery, search::StudyState};
use serde::{Deserialize, Serialize};

const DAYS: [u8; 5] = [1, 3, 7, 14, 30];
#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Outcome {
    Incorrect,
    Assisted,
    Independent,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(tag = "type", rename_all = "snake_case", deny_unknown_fields)]
pub enum Action {
    Review { enabled: bool },
    Mastered { enabled: bool },
    FlagWrong,
    Graded { outcome: Outcome },
}
#[derive(Debug, Default, Clone, Copy, Serialize, Deserialize)]
pub struct Record {
    pub state: StudyState,
    pub mistakes: u64,
    pub due_at: Option<i64>,
    // Number of consecutive independent successes, capped at the last interval.
    streak: u8,
}
impl Record {
    /// Validate personal progress from an offline export before first import.
    pub fn valid_import(&self) -> bool {
        self.streak <= DAYS.len() as u8
            && self.mistakes <= 1_000_000
            && (!self.state.wrong || self.state.mastery == Mastery::Learning)
            && self
                .due_at
                .is_none_or(|time| (0..=4_102_444_800).contains(&time))
    }

    pub fn apply(mut self, action: Action, now_unix: i64) -> Result<Self, &'static str> {
        use Action::*;
        use Outcome::*;
        let s = &mut self.state;
        match action {
            Review { enabled } => s.review = enabled,
            Mastered { enabled: true } if s.wrong => {
                return Err("retry independently before marking mastered");
            }
            Mastered { enabled } => {
                s.mastery = if enabled {
                    Mastery::Mastered
                } else {
                    Mastery::Learning
                };
                if enabled && self.due_at.is_none() {
                    self.due_at = Some(now_unix + 86400)
                }
            }
            FlagWrong
            | Graded {
                outcome: Incorrect | Assisted,
            } => {
                if matches!(action, FlagWrong | Graded { outcome: Incorrect }) {
                    s.wrong = true;
                    if matches!(action, Graded { .. }) {
                        self.mistakes += 1;
                    }
                }
                s.mastery = Mastery::Learning;
                self.streak = 0;
                self.due_at = Some(now_unix + 86400);
            }
            Graded {
                outcome: Independent,
            } => {
                s.wrong = false;
                if s.mastery == Mastery::New {
                    s.mastery = Mastery::Learning
                }
                // Repeating the same question before it is due cannot extend the interval.
                if self.streak == 0 || self.due_at.is_none_or(|due| due <= now_unix) {
                    let idx = usize::from(self.streak).min(DAYS.len() - 1);
                    self.due_at = Some(now_unix + i64::from(DAYS[idx]) * 86400);
                    self.streak = (self.streak + 1).min(DAYS.len() as u8);
                }
            }
        }
        Ok(self)
    }
}
