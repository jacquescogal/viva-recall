# grade-appeals

## Purpose

Disputing a mark: the appeal chat, its seven outcomes, edits gated by the regression bank, and FSRS overrides.

## Requirements

### Requirement: Dispute any mark
The system SHALL let the user dispute any auto-marked review, and any `unsure` mark, from the review screen or from mark history, and any marked free-text answer of a finished exam, from the exam's review mode. Disputing SHALL open an appeal chat with the appeal agent. Multiple-choice marks and multiple-choice exam answers are the exception: they are marked by the chosen option, not by checks, and SHALL NOT be disputable.

#### Scenario: Dispute from review screen
- **WHEN** the user taps Dispute on a `wrong` verdict
- **THEN** an appeal chat opens for that mark

#### Scenario: Multiple-choice mark
- **WHEN** the user views a multiple-choice mark on the review screen or in mark history, or an appeal is requested for it
- **THEN** no Dispute action is offered, the request fails with a message saying multiple-choice marks can't be disputed, and no appeal is created

#### Scenario: Dispute an exam answer
- **GIVEN** a finished exam with a free-text answer marked wrong
- **WHEN** the user taps Dispute on it in the exam's review mode
- **THEN** an appeal chat opens with that exam answer as the disputed answer

### Requirement: Appeal agent context
The appeal agent SHALL receive the card's question and answer key, the check set used to mark the disputed answer (labelled as the check set used for marking, with its version), the learner's answer, every check's probability and band, the verdict and its reason, the card's regression bank, and the card's past appeal outcomes. The agent SHALL treat the card's answer key as the authority on what is correct, not how persuasive the user's argument is.

#### Scenario: Persuasive but wrong argument
- **WHEN** the user argues their answer is right but it contradicts the card's answer key
- **THEN** the agent explains, quoting the answer key, why the mark stands

#### Scenario: Check set labelled as the one used for marking
- **WHEN** an appeal on a study mark or an exam answer sends a message
- **THEN** the agent's context labels the check set "Check set used for marking (version N)", where N is the version that marked the disputed answer

### Requirement: Seven appeal outcomes
Every appeal SHALL end with exactly one of these seven outcomes, recorded as its `fix_type`: `learner_wrong`, `marker_misjudged`, `paraphrase_rejected`, `unanticipated_answer`, `confusing_check`, `ambiguous_question` or `answer_key_wrong`.

#### Scenario: Unsure resolved by appeal
- **WHEN** an appeal on an `unsure` mark closes with any outcome
- **THEN** the agent's final verdict (correct or wrong) is turned into an FSRS rating and applied

### Requirement: Outcomes that leave the checks unchanged
Two outcomes SHALL leave the card and its checks unchanged:
- `learner_wrong`: the mark stands and nothing changes
- `marker_misjudged`: the marker got a clearly written check wrong; this mark is overridden and nothing else changes

#### Scenario: Most common outcome
- **WHEN** the agent concludes the learner was wrong
- **THEN** the appeal closes as `learner_wrong`, the mark and FSRS state are unchanged, and the explanation is saved with the appeal

#### Scenario: Marker misjudged leaves the checks alone
- **WHEN** an appeal closes as `marker_misjudged`
- **THEN** no new check-set version is saved and the card's question and answer are unchanged

### Requirement: Outcomes that edit only the checks
Three outcomes SHALL change the card's checks and leave its question and answer as they are:
- `paraphrase_rejected`: a check's `true` criterion is broadened by stating the principle, not by pasting in the learner's wording
- `unanticipated_answer`: a new alternative check is added to an existing any-of group, or a new group is added
- `confusing_check`: a check is split or rewritten so it judges one thing

#### Scenario: Confirmed check edit saves a new version
- **WHEN** the user confirms an `unanticipated_answer` proposal whose check set passes the regression bank
- **THEN** a new check-set version is saved and recorded on the appeal

### Requirement: Outcomes that change the card's question or answer
Two outcomes SHALL change the card's question or answer:
- `ambiguous_question`: the question is rewritten, its checks are revised (see Check edits pass the regression bank), and earlier marks on the card are flagged suspect
- `answer_key_wrong`: the user updates the card's answer, and the checks are regenerated

#### Scenario: Answer key corrected
- **WHEN** the user confirms an `answer_key_wrong` proposal with a new answer
- **THEN** the card's answer is replaced with the new answer and its checks are regenerated

### Requirement: Structured outcome proposal and user confirmation
The appeal agent SHALL end the chat with a structured outcome proposal: the `fix_type`, the verdict for this mark, and any proposed check-set changes. Nothing SHALL be applied until the user confirms it. The user SHALL be able to reject the proposal and keep chatting.

#### Scenario: User rejects a proposed edit
- **WHEN** the agent proposes `paraphrase_rejected` with a criterion change and the user rejects it
- **THEN** no change is applied and the chat continues

### Requirement: Check edits pass the regression bank
Any appeal outcome that changes checks (`paraphrase_rejected`, `unanticipated_answer`, `confusing_check`, `ambiguous_question`) SHALL first run the regression-bank gate (see marking-checks), and the result SHALL be shown to the agent and the user. If the gate fails, the agent SHALL revise its proposal or explain why, and SHALL NOT activate the version unless the user chooses Save anyway.

#### Scenario: Proposed loosening breaks the bank
- **WHEN** a proposed criterion change makes the seeded misconception answer pass
- **THEN** the agent sees the failing entry and proposes a narrower change

### Requirement: Disputed answer joins the regression bank
When an appeal closes, the disputed learner answer SHALL be added to the card's regression bank with the final verdict and source `appeal`.

#### Scenario: Bank grows
- **WHEN** an appeal closes as `paraphrase_rejected` with final verdict `correct`
- **THEN** the learner's answer is in the regression bank with expected verdict `correct`

### Requirement: Override applies to FSRS
When an appeal changes the verdict of a mark that already has an FSRS rating, the system SHALL apply the schedule replay described in review-scheduling. An appeal on an exam answer SHALL instead change only that exam answer's verdict and the exam's score, and SHALL NOT change FSRS state or the review log.

#### Scenario: Marker misjudged
- **WHEN** an appeal closes as `marker_misjudged` with final verdict `correct` on a review rated Again
- **THEN** the original log entry is superseded by one rated Good and the card's schedule is replayed

#### Scenario: Exam answer overridden
- **WHEN** an appeal on an exam answer marked wrong closes as `marker_misjudged` with final verdict `correct`
- **THEN** the exam answer is correct and the exam's score goes up by one, and the card's FSRS state and review log are unchanged

### Requirement: Suspect marks
When an appeal closes as `ambiguous_question`, the system SHALL flag every earlier mark on that card as suspect and show the flag in mark history. FSRS state SHALL NOT change automatically.

#### Scenario: Question rewritten
- **WHEN** a question is rewritten through an appeal
- **THEN** every earlier mark on the card shows a "suspect: question changed" flag

### Requirement: Appeal record
Each appeal SHALL be stored with what it disputes (its mark ID, or the exam and question position for an exam answer), the chat transcript, the outcome proposal, the confirmed `fix_type`, the old and new check-set versions (if they changed), and timestamps. Appeals on a card's exam answers SHALL show in the card's appeal history with its other appeals, and each appeal in that history SHALL say whether it came from an exam or from study.

#### Scenario: Review past appeals
- **WHEN** the user opens a card's appeal history
- **THEN** each appeal shows its outcome, transcript, and any check-version change

#### Scenario: Exam appeal in the card's history
- **GIVEN** a closed appeal on an exam answer for a card
- **WHEN** the user opens that card's appeal history
- **THEN** the appeal is listed with its outcome

#### Scenario: Exam and study appeals are labelled
- **GIVEN** a card with one appeal on a study mark and one on an exam answer
- **WHEN** the card's Appeals tab is shown
- **THEN** the exam appeal's source reads Exam and the other's reads Study

### Requirement: Appeal agent text formatting
The appeal chat SHALL render inline emphasis in agent-written text, both chat messages and the proposal explanation: `**bold**` as bold, `*italic*` or `_italic_` as italic, and `` `code` `` as inline code. All other markdown SHALL be shown as plain text, line breaks SHALL be kept, and agent text SHALL never be rendered as HTML or links. The learner's own messages SHALL be shown verbatim.

#### Scenario: Bold quote from the answer key
- **WHEN** the agent replies `The key says **"As a dwarf planet."**`
- **THEN** the chat shows `"As a dwarf planet."` in bold, with no asterisks

#### Scenario: Proposal explanation is formatted
- **WHEN** a proposal's explanation contains `` `kp1` `` and `**dwarf**`
- **THEN** the proposed outcome panel shows `kp1` as inline code and `dwarf` in bold

#### Scenario: Unsupported markdown stays as text
- **WHEN** an agent message contains `## Heading`, `- item` lines or `[link](https://example.com)`
- **THEN** those characters are shown as written, on their own lines, and no link is created

#### Scenario: HTML is not interpreted
- **WHEN** an agent message contains `<b>hi</b>` or `<img src=x onerror=alert(1)>`
- **THEN** the text is shown literally and no element is created from it

#### Scenario: Unmatched markers stay as text
- **WHEN** an agent message contains `2 * 3 = 6` or an opening `**` with no closing `**`
- **THEN** the asterisks are shown as written

#### Scenario: Learner messages are verbatim
- **WHEN** the learner sends `I wrote **dwarf**`
- **THEN** their message is shown with the asterisks, unformatted

#### Scenario: Saved transcripts render the same way
- **WHEN** the learner reopens an appeal whose saved transcript has agent messages with `**bold**`
- **THEN** those messages show bold text, with no asterisks

### Requirement: Appeal agent writes plain prose
The appeal agent's instructions SHALL ask for short plain sentences without headings, lists or tables, using bold only to quote the answer key or the learner's answer.

#### Scenario: Prompt states the formatting rule
- **WHEN** the appeal agent's system prompt is built
- **THEN** it includes the instruction to write plain sentences and to use bold only for quotes

### Requirement: Exam appeals run like study appeals
An appeal on an exam answer SHALL run as a study appeal does: the agent receives the card, the check set that marked the answer, the exam answer with its verdict, reason and check results, the regression bank and past appeals, and it ends with one of the seven outcomes, gated and confirmed as in study. The agent's context SHALL show the question as it was asked in the exam and, when the card's question has been edited since, the card's current question too.

#### Scenario: Agent sees the exam answer
- **WHEN** the learner sends a message in an appeal on an exam answer
- **THEN** the agent's context holds the exam answer, its verdict and reason, its check results and the check set that marked it

#### Scenario: Card question edited after the exam
- **GIVEN** an exam answer whose card's question was edited after the exam
- **WHEN** an appeal on it sends a message
- **THEN** the agent's context shows the question as asked in the exam, labelled as such, and the card's current question

#### Scenario: Card question unchanged
- **GIVEN** an exam answer whose card's question is unchanged since the exam
- **WHEN** an appeal on it sends a message
- **THEN** the agent's context shows the question as asked in the exam once, with no separate current question

### Requirement: Exam appeals fix the card
Confirmed check, question and answer-key changes from an exam appeal SHALL apply to the card as in study, and the exam answer SHALL join the card's regression bank with the final verdict and source `appeal`.

#### Scenario: Check fix from an exam lands on the card
- **GIVEN** an appeal on an exam answer that proposes `unanticipated_answer` with a check set that passes the bank
- **WHEN** the user confirms it
- **THEN** a new check-set version is the card's active check set, recorded on the appeal, and the exam answer is in the card's regression bank with the final verdict and source `appeal`

### Requirement: Answer key fixes on cloze cards
Confirming an `answer_key_wrong` outcome on a cloze card SHALL split the new answer on "; " and, when it has exactly one part per hidden span of the note's passage, replace the spans' texts in order, keeping any hints, and save the passage through the note's cloze edit, so the note and its cards stay in step and changed cards regenerate. Otherwise the outcome SHALL be refused: sent back to the agent as invalid, and refused at confirm with nothing changed.

#### Scenario: Answer key corrected on a cloze card
- **GIVEN** a cloze card whose note's passage is "{{c1::Rate hikes::cause}} slow inflation."
- **WHEN** the user confirms an `answer_key_wrong` proposal with new answer "Interest rate rises"
- **THEN** the note's passage is "{{c1::Interest rate rises::cause}} slow inflation.", the card's answer is "Interest rate rises", and its checks are regenerated

#### Scenario: Several hidden spans replaced in order
- **GIVEN** a cloze card whose passage is "{{c1::Rate hikes}} slow {{c1::inflation}}."
- **WHEN** an `answer_key_wrong` proposal with new answer "Rate rises; price growth" is confirmed
- **THEN** the passage is "{{c1::Rate rises}} slow {{c1::price growth}}."

#### Scenario: Mismatched answer refused
- **GIVEN** a cloze card whose passage has two hidden spans
- **WHEN** the appeal agent proposes `answer_key_wrong` with a one-part new answer
- **THEN** the proposal is sent back as invalid, and confirming a stored one is refused with the passage unchanged
