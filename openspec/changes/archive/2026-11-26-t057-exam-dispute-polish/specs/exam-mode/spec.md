## MODIFIED Requirements

### Requirement: Adjusted exam marks
When an appeal on an exam answer closes with a verdict different from the answer's, that answer's verdict SHALL change to the appeal's, its reason SHALL become the appeal's explanation, the exam's score SHALL be recounted, and the answer and exam SHALL show as adjusted. An appeal that keeps the verdict SHALL leave the verdict, reason and score as they were. Other answers, in this or any other exam, SHALL keep the marks they were given against their check set.

#### Scenario: Verdict changed by an appeal
- **GIVEN** a finished exam scored 1 of 2, whose free-text answer at question 2 was marked wrong
- **WHEN** an appeal on it closes as `marker_misjudged` with final verdict correct
- **THEN** question 2 is correct with the appeal's explanation as its reason, the score is 2 of 2, and the exam is adjusted

#### Scenario: Mark stands
- **WHEN** an appeal on an exam answer closes as `learner_wrong`
- **THEN** the answer's verdict, reason and the exam's score are unchanged and the exam is not adjusted

#### Scenario: Check fix leaves other exams alone
- **GIVEN** two finished exams that asked the same card, both answers marked wrong
- **WHEN** an appeal on the first exam's answer saves a new check set and changes its verdict to correct
- **THEN** the second exam's answer is still wrong and that exam is not adjusted

## ADDED Requirements

### Requirement: Disputed exam answer follows a new check set
When an exam appeal saves a new check-set version, the disputed answer SHALL move to that version whether or not its verdict changed. Its stored check results SHALL become its results against the new version from the confirm-time regression run, or none when that run has none, and SHALL NOT stay the old version's.

#### Scenario: New check set with the verdict kept
- **GIVEN** a finished exam answer marked wrong against check-set version 1
- **WHEN** an appeal on it closes as `paraphrase_rejected` with final verdict wrong and saves version 2
- **THEN** the answer's check set is version 2 and its check results are not version 1's results, while its verdict, reason, the exam's score and `adjusted_from` are unchanged and the exam is not adjusted

### Requirement: Disputability is looked up once per exam list
When exams are listed or one exam is opened, whether each finished answer can be disputed SHALL be decided with one lookup of the cards and one lookup of the check sets for the whole call, not one lookup per answer. The outcome SHALL be the same as checking each answer on its own.

#### Scenario: Listing several finished exams
- **GIVEN** 3 finished exams of 5 answers each
- **WHEN** exams are listed
- **THEN** the cards are looked up once and the check sets once for the whole list, and each answer's disputable value is what it was before
