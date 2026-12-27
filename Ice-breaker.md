# 历史概念稿（不属于当前 MVP）：TA 狼人杀全班协作搜索游戏

> **HISTORICAL / BACKLOG — 禁止工程使用。** 本文是基于 Speed Networking、实名节点、Team 和奖励机制的早期课堂活动探索，不属于 2026-09-01 Classroom Tool MVP，也不是当前产品、视觉或技术 handoff。
>
> 当前唯一 Activity 是可配置 Exit Pulse。Speed Networking、Team、项目小组、社交图、TA 狼人杀、Assignment 奖励和本文中的姓名/城市/兴趣字段均已延期；不得据此创建导航、Catalog、接口、Schema、种子数据或验收项。未来若恢复该概念，必须重新完成隐私评审、老师确认和独立 Slice/Gate。

## 1. Game concept

**TA 狼人杀：全班协作搜索游戏** is a 15-minute, whole-class social-deduction exercise. Two teaching assistants are attending the first classes without revealing their roles. Students know that exactly two members of the class are hidden TAs.

The class does not win by interrogating people or guessing from personality. It wins by treating the problem as a **combinatorial search space**, asking a limited number of high-information questions, updating the remaining candidate pairs, and identifying both hidden TAs before the question budget expires.

The instructor is the only person who answers investigation questions. The two hidden TAs participate in random student groups, but they do not answer questions about the secret identities.

The public evidence is the class connectivity graph produced by Speed Networking. Each node may contain:

- Student name
- Home city 
- Hobby or hobby cluster 
- What the student wants to learn
- Direct connections
- Number of people met

Private notes, focus-integrity events, and sensitive information are never part of the game.

## Mandatory game-rules display

Before random groups are formed or the graph is unlocked, the classroom display must show the complete rules below. The instructor reads them aloud, and every student acknowledges them in the tool before play begins.

> ### GAME RULES
>
> 1. Exactly two people in the class are hidden TAs.
> 2. Use only the public information already shown in the classroom tool and connectivity graph.
> 3. All investigative questions must be submitted in the classroom tool's chatbox.
> 4. Every submitted question is addressed to the instructor. Only the instructor answers it.
> 5. Do not ask another student, privately or publicly, "Are you a TA?"
> 6. Do not ask classmates any question intended to reveal new clues about who the TAs are.
> 7. Do not investigate through face-to-face conversation, private messages, WeChat, group chats, gestures, side channels, or communication outside the classroom tool.
> 8. Groups may discuss strategy internally, but may use only public graph data and previous instructor answers.
> 9. Do not use personal appearance, age, confidence, expertise, sociability, or stereotypes as evidence.
> 10. The instructor may invalidate any question. An invalidated question consumes the group's turn and counts toward the class total.
> 11. Do not ask compound, subjective, ambiguous, or private-information questions.
> 12. The class wins by reducing the combinatorial search space—not by interrogating people.

### Allowed interaction

Students may:

- Discuss public evidence with members of their assigned group
- Explore and filter the public graph
- Design a Yes/No question using public dimensions
- Submit the group question through the tool's chatbox
- Read the instructor's published answer and the shared question history

### Prohibited interaction

Students may not:

- Direct an investigative question to another student or suspected TA
- Ask anyone whether they are a TA
- Ask classmates to confirm or deny clues
- Request additional personal facts beyond the public data already collected
- Send private messages or WeChat messages to investigate identities
- Use a class group chat to poll, accuse, or investigate classmates
- Coordinate through gestures, written notes, or another unrecorded channel to obtain new evidence
- Pressure a classmate to answer, defend themselves, or explain their behavior

Normal group discussion is allowed, but it must analyze existing public evidence rather than generate new evidence from classmates.

### Tool presentation and acknowledgement

- Show the rules full-screen before the game starts.
- Require each student to select **I understand and agree** before accessing the graph.
- Keep a persistent **Rules** button visible throughout the game.
- Display the reminder **Questions go to the instructor through the chatbox only** above the question-entry field.
- Show a shorter reminder on the classroom display while the game is active.
- Allow the instructor to pause submissions and redisplay the rules at any time.

---



## 2. Learning goals

By the end of the exercise, students should be able to:

1. **Represent an ambiguous real-world problem as a search space.**
  Model the hidden-TA problem as all possible unordered pairs of students.
2. **Use information gain to design better questions.**
  Prefer questions that divide the remaining candidate space as evenly as possible.
3. **Update hypotheses from evidence.**
  Remove candidate pairs that conflict with each instructor answer.
4. **Distinguish evidence from intuition.**
  Use graph properties and known attributes rather than popularity, confidence, or stereotypes.
5. **Collaborate at class scale.**
  Share information across random groups and optimize the class's total question budget.
6. **Understand graph-based reasoning.**
  Use clusters, neighborhoods, paths, degrees, and bridge positions to define searchable subsets.
7. **Recognize the value of calibrated uncertainty.**
  State how many possibilities remain and avoid claiming certainty before the evidence supports it.
8. **Connect the activity to agent architecture.**
  Experience a loop of state representation, action selection, observation, state update, and termination.

---



## 3. The combinatorial search space

If the class contains n possible students and exactly two are hidden TAs, the initial number of possible unordered TA pairs is:

S_0 = \binom{n}{2} = \frac{n(n-1)}{2}

Examples:


| Class size | Initial candidate pairs |
| ---------- | ----------------------- |
| 20         | 190                     |
| 40         | 780                     |
| 60         | 1,770                   |
| 80         | 3,160                   |


After every instructor answer, the classroom tool removes all pairs inconsistent with that answer and render the remainder again.

The display continuously shows:

- Questions used and remaining
- Candidate pairs before the latest question
- Candidate pairs after the answer
- Percentage reduction
- Remaining candidate count
- Whether one TA has become logically certain
- Possible partners remaining after the first TA is isolated
- Whether the class has reached one unique pair

The candidate identities should not be displayed automatically unless the instructor enables that view. The default public view shows the size and structure of the search space, while groups use the graph to maintain their own suspect sets.

### Partial revelation

It is possible to identify one TA before identifying the second. Let P be the current set of remaining candidate pairs. A student is logically certain to be a TA when that student appears in **every** pair in P:


\bigcap_{p \in P} p \neq \varnothing


If one student appears in every remaining pair, the instructor reveals that student as **TA 1** immediately. The search space then changes from unordered pairs to the remaining candidates for **TA 2**.

Example:

```text
Remaining pairs:
(Alex, Chen)
(Alex, Divya)
(Alex, Fatima)
(Alex, Ming)
```

Alex is now proven to be one TA. The second TA still has four possible identities. The class continues searching rather than ending the game.

---



## 4. Free strategic hint

Before the game starts, the instructor gives the class one free hint:

> **A strong question maximizes the expected reduction of the remaining search space. Try to divide the remaining candidate pairs as close to 50/50 as possible.**



### Example for a class of 60

There are:

\binom{60}{2} = 1,770

possible hidden-TA pairs.

A weak early question is:

> Is Student A one of the hidden TAs?

If the answer is no, only 59 pairs are removed and 1,711 remain. The likely answer therefore produces very little progress.

A stronger question is:

> Is at least one hidden TA in this graph-defined set of 18 students?

If the answer is **no**, both TAs must be among the other 42 students:

\binom{42}{2} = 861

pairs remain.

If the answer is **yes**, approximately:

1,770 - 861 = 909

pairs remain.

The question therefore divides the search space into branches of 861 and 909 possibilities—very close to half.

For the initial search, a near-balanced set contains approximately:

n\left(1-\frac{1}{\sqrt{2}}\right) \approx 0.293n

students when the question is, “Is at least one TA in this set?”

Students do not need to calculate this formula during the game. The example demonstrates the principle: **ask about a carefully selected group before asking about one individual.**

### Hint after the first TA is revealed

Once TA 1 is known and m possible identities remain for TA 2, the problem becomes an ordinary one-person search. A near-optimal question asks whether TA 2 belongs to a set containing approximately half of those m candidates.

Example:

> TA 1 has been revealed and 23 candidates remain for TA 2. Ask whether TA 2 is in a well-defined set of 11 or 12 candidates.

This creates branches of approximately equal size and can identify TA 2 in as few as:


\left\lceil \log_2 23 \right\rceil = 5


additional questions.

---



## 5. Valid question format

Questions must be objectively answerable by the instructor as **Yes** or **No** using the secret TA identities and public graph data.

Every question must define a set or property precisely enough for the classroom tool to evaluate.

### Valid examples (may not be the most effective)

- Is at least one hidden TA in the AI-agent learning-goal cluster?
- Are both hidden TAs in the largest connected component?
- Is at least one hidden TA a direct neighbor of Chen?
- Is exactly one hidden TA among students with more connections than the class median?
- Is at least one hidden TA within two hops of Student A?
- Are the two hidden TAs directly connected?
- Do the hidden TAs belong to different hobby clusters?
- Is at least one hidden TA on a shortest path between these two graph communities?
- Is at least one hidden TA in this explicitly selected set of 18 nodes?



### Bad examples

- Are you a TA?
- Can you tell us whether someone in your group is a TA?
- Did you notice anyone behaving like a TA during networking?
- Who looks most like a TA?
- Is the TA probably from Shenzhen?
- Does this person seem too knowledgeable?
- Did someone behave suspiciously?
- Who should we vote for?
- Is one of these people “TA-like”?

Invalid questions include questions directed toward classmates, attempts to collect offline clues, subjective judgments, stereotypes, undefined terms, compound conditions, and information outside the agreed public game state.

### Question normalization and instructor invalidation

Before the group raises its question, it may revise the draft without consuming a turn. Once the instructor calls the group and the question is stated, the turn is committed.

The instructor may ask the group to clarify:

- The exact node set
- Whether the condition is “at least one,” “both,” or “exactly one”
- Which graph snapshot is authoritative
- How a learning-goal or hobby cluster is defined

After clarification, the instructor either accepts the question and answers **Yes** or **No**, or marks it **Invalid**.

An instructor-invalidated question:

- Consumes the group's turn
- Increments the global question total by one
- Counts against the theoretical-limit reward
- Produces no Yes/No answer
- Removes no candidate pairs
- Places the group into normal Cooldown
- Appears in question history with status **Invalid** and reduction **0%**

The instructor briefly states the reason, such as subjective wording, an undefined set, private information, a compound question, or a condition that cannot be evaluated from the agreed game state.

---



## 6. Random group formation

Students are randomly assigned to groups of **4–6** by the classroom tool.

Recommended group count:


| Class size | Approximate grouping |
| ---------- | -------------------- |
| 20         | 4 groups of 5        |
| 40         | 8 groups of 5        |
| 60         | 12 groups of 5       |
| 80         | 16 groups of 5       |


The two hidden TAs join random groups like everyone else. They may contribute truthful graph reasoning, but they may not disclose the answer, access the instructor's secret view, or intentionally sabotage the class.

---



## 7. Massive collaborative turn system

The class shares one global question budget. Groups are not playing against one another; they are different reasoning units working on the same search problem.

### Question queue

1. Every group begins in **Ready** state.
2. A Ready group may press **Raise Question**.
3. The classroom tool places the group in a visible queue.
4. The instructor calls the next group.
5. The spokesperson types the question in the tool's chatbox for all to see. The question is addressed only to the instructor.
6. The instructor confirms the normalized question and answers Yes or No, or marks it Invalid.
7. The tool updates the candidate space after Yes/No; an Invalid turn leaves the candidate space unchanged.
8. The group enters **Cooldown** and cannot immediately ask again.



### Cooldown rule

A group leaves Cooldown only after:

- At least one different group has completed a committed turn, whether answered or invalidated, and
- The re-entering group has submitted a new proposed question based on the updated state.

No group may ask two consecutive questions.

To prevent two fast groups from alternating and dominating the game, if the alternating group is next, push it down order queue one more. 

---



## 8. Question budget



### Pair-search information limit

When neither TA is known, unrestricted Yes/No questions require at least:

\left\lceil \log_2 \binom{n}{2} \right\rceil

perfectly balanced answers would be required in the best theoretical case.

This remains the tight information-theoretic lower bound for identifying the unordered pair, even when one TA happens to become certain before the other.

### Explicit two-stage limit

If the strategy deliberately isolates one TA and then searches for the other, a simple worst-case lower bound is:


\left\lceil \log_2 n \right\rceil
+
\left\lceil \log_2 (n-1) \right\rceil


The first term identifies one person from n candidates. Once that person is known, the second term identifies the other TA from at most n-1 candidates.

This explicit two-stage strategy can require more questions than an optimal pair-search strategy because some earlier answers may contain information about both identities at once.


| Class size | Initial pairs | Optimal pair lower bound | Explicit two-stage lower bound |
| ---------- | ------------- | ------------------------ | ------------------------------ |
| 20         | 190           | 8                        | 10                             |
| 40         | 780           | 10                       | 12                             |
| 60         | 1,770         | 11                       | 12                             |
| 80         | 3,160         | 12                       | 14                             |




### Dynamic limit after TA 1 is revealed

Suppose the first TA becomes certain after q_1 questions and there are m possible identities remaining for the second TA. At least:


\left\lceil \log_2 m \right\rceil


additional balanced Yes/No questions are required. The dynamic theoretical requirement is therefore:


q_1 + \left\lceil \log_2 m \right\rceil


Examples:


| Possible identities for TA 2 | Minimum additional questions |
| ---------------------------- | ---------------------------- |
| 2                            | 1                            |
| 3–4                          | 2                            |
| 5–8                          | 3                            |
| 9–16                         | 4                            |
| 17–32                        | 5                            |
| 33–64                        | 6                            |
| 65–79                        | 7                            |


The classroom tool recalculates this number immediately after every answer.

### Recommended classroom budget

Use the larger of the pair-search allowance and the explicit two-stage allowance, plus a small human-coordination margin:

Q = \max\left(
\left\lceil \log_2 \binom{n}{2} \right\rceil + 3,
\left\lceil \log_2 n \right\rceil + \left\lceil \log_2(n-1) \right\rceil + 1
\right)

For the supported class sizes, this produces:


| Class size | Recommended budget |
| ---------- | ------------------ |
| 20         | 11                 |
| 40         | 13                 |
| 60         | 14                 |
| 80         | 15                 |


The instructor can set a fixed budget before class and cap it at **15 questions**. This operational budget is deliberately larger than the theoretical benchmark L. The class may continue playing after it passes L, but the reward drops from the whole-class Homework Pass to the Winning Person and Winning Group rewards.

The class wins when:

- Both TA identities are logically certain,
- A group asks the final decisive question that isolates the second TA or uniquely determines the pair, and
- The final answer is submitted before the instructor closes the exercise.

If several pairs remain when the budget expires, the class makes one final unassisted vote. The result is recorded as a partial solution.

---



## 9. In-class run of show

The game uses one elapsed-time clock that **counts up from 00:00**. It never counts down and does not switch modes when the first TA is revealed. The question count remains the primary performance constraint. The instructor manages classroom pacing and ends the exercise after the identities are found or when the available class period must move on.


| Phase                      | Activity                                                                                      |
| -------------------------- | --------------------------------------------------------------------------------------------- |
| Rules                      | Instructor explains hidden roles, theoretical limit, valid questions, turn order, and rewards |
| Free hint                  | Instructor demonstrates how a balanced question reduces the search space                      |
| Random grouping            | Tool forms groups of 4–6 and students assign temporary roles                                  |
| Graph exploration          | Every student independently explores the graph and prepares candidate questions               |
| Collaborative search       | Groups queue questions; instructor answers; tool updates the search space                     |
| Partial reveal, if reached | Instructor reveals TA 1 and the tool converts the problem into a search for TA 2              |
| Final identification       | The decisive question makes both identities logically certain                                 |
| Reveal and debrief         | Instructor reveals both TAs, winning group, and information-gain history                      |




### Count-up timer and pacing

- Start the elapsed-time clock when the instructor opens the first question round.
- Show elapsed time in `MM:SS` format.
- Continue counting up after TA 1 is revealed.
- Never show time remaining.
- Never switch to a countdown.
- Do not impose a hard timer transition.
- Show only questions used, theoretical limit, current candidate space, and group queue.
- The instructor may remind groups to keep questions concise.
- Groups reason in parallel while another group is asking.
- A proposed question may be revised before it consumes a question.
- The instructor may stop the exercise if it begins to displace required class content.

When TA 1 becomes certain, the instructor announces:

> TA 1 has been logically isolated. You are now searching for the second TA.

The public tool then shows:

- Revealed TA 1
- Number m of possible remaining partners
- Minimum additional questions \lceil\log_2 m\rceil
- Total questions already used
- Current reward tier still achievable

If both identities become certain at the same time, the game ends immediately and the decisive group wins.

---



## 10. Student graph and classroom display

Every student can open the same public tool on a phone, tablet, or computer. Students may independently manipulate the graph without changing what other students see.

The student tool has **no answer box** and never exposes the hidden TA identities, the correct Yes/No answer, or instructor-only calculations.

### Student graph exploration

Each student can:

- Group or color nodes by home city
- Group or color nodes by hobby
- Group or color nodes by learning goal
- Combine dimensions, such as hobby plus learning goal
- Show confirmed Speed Networking connections
- Highlight direct neighbors of a selected person
- Highlight second-hop connectors
- Show connected components
- Show degree and bridge nodes
- Select an arbitrary set of nodes for a proposed question
- Save a private shortlist or candidate pair
- Preview the size of the selected public node set

Possible dimensions should be generated from information already collected during Speed Networking. The interface should support new instructor-approved dimensions later without redesigning the graph.

Student filters are exploratory and local. When a group submits a question, its selected node set is attached to the proposal so the instructor sees exactly what the question refers to.

### Shared classroom display

The main classroom display combines the public graph, question history, candidate-space size, rewards, and group queue.

### Header

Before either TA is revealed:

```text
TA 狼人杀：全班协作搜索

Questions used: 5
Theoretical limit: 11
Candidate pairs remaining: 216 of 1,770
Elapsed time: 04:12
Current reward tier: Whole-class Homework Pass still achievable
```

After the first TA is revealed:

```text
TA 1 FOUND: [Name]

Find TA 2
Possible identities: 23
Minimum additional questions: 5
Total questions used: 7
Elapsed time: 06:35
Current reward tier: Winning-person and Winning-Group rewards
```



### Shared graph

- Student names as nodes
- Confirmed Speed Networking edges
- Filters for city, hobby, and learning-goal clusters
- Direct-neighbor and two-hop highlighting
- Connected components
- Degree and bridge overlays
- Current question's selected node set highlighted



### Question history (example)


| #   | Group | Question                              | Answer | Before | After | Reduction |
| --- | ----- | ------------------------------------- | ------ | ------ | ----- | --------- |
| 1   | G4    | At least one TA in set S?             | Yes    | 1,770  | 909   | 48.6%     |
| 2   | G1    | Are both TAs in the main component?   | Yes    | 909    | 702   | 22.8%     |
| 3   | G7    | At least one TA in the agent cluster? | No     | 702    | 338   | 51.9%     |




### Group queue

```text
ASKING: Group 7
QUEUE: Groups 2, 5, 8, 11
COOLDOWN: Groups 1, 4
PASS: Groups 3, 6
```



### Information-quality indicator

Before the instructor answers, the tool may show the asking group:

- Estimated branch sizes
- Worst-case remaining candidates
- Expected reduction
- Whether the question is redundant

It does not reveal the answer or the hidden identities.

Example:

```text
If YES: 112 candidate pairs remain
If NO: 104 candidate pairs remain
Worst case: 112
Balance score: Excellent
```

The group may submit or revise.

---



## 11. Instructor console

The instructor console is the same graph interface with one additional private component: the **Answer Box**. Only the instructor can see it.

Questions enter the instructor console only through the classroom tool's chatbox. The instructor does not accept investigative questions asked aloud to another student or submitted through an outside communication channel.

### Instructor-only Answer Box

The Answer Box shows:

- Hidden TA identities
- Current proposed question
- Exact selected node set
- Normalized Yes/No condition
- Correct answer: **Yes** or **No**
- Candidate count before the answer
- Candidate count after Yes
- Candidate count after No
- Actual candidate count after the correct answer
- Whether one TA becomes certain
- Whether both TAs become certain
- Whether the question is redundant

The instructor reads the answer from the box and announces it verbally. Students never see the Answer Box. The system does not automatically publish the answer until the instructor confirms it.

Instructor controls:

- Approve or reject question wording
- Confirm and publish the Yes/No answer
- Undo the last answer if entered incorrectly
- Freeze the queue
- Hide or reveal candidate names
- Reveal TA 1 when logically certain
- Reveal the TAs

---



## 12. Winning question and reward

The **winning question** is the valid question whose answer makes both TA identities logically certain. It may:

- Reduce the candidate-pair set to exactly one pair, or
- Isolate TA 2 after TA 1 has already been revealed.

The student spokesperson who submits the winning question through the classroom-tool chatbox is the **Winning Person**. The random group that developed and submitted it is the **Winning Group**. The group roster is locked when random groups are created.

### Published theoretical benchmark

Before the game, the instructor announces:

> If the class identifies both TAs using no more than the theoretical pair-search limit, everyone receives one Homework Pass.

The published benchmark is:


L = \left\lceil \log_2 \binom{n}{2} \right\rceil



| Class size | Whole-class benchmark |
| ---------- | --------------------- |
| 20         | 8 questions           |
| 40         | 10 questions          |
| 60         | 11 questions          |
| 80         | 12 questions          |


Every committed group turn counts toward the benchmark, including a question that the instructor marks Invalid. Draft revisions made before the group is called do not count.

### Reward Tier A: Theoretical-limit solution

If both TAs are logically identified in L or fewer committed group turns:

- **Every student in the class receives one Homework Pass.**
- The Winning Person and Winning Group are still recognized.
- The higher whole-class reward replaces the lower-tier 48-hour extension.



### Reward Tier B: Solution above the theoretical limit

If both TAs are identified after more than L committed group turns:

- The **Winning Person** receives one Homework Pass.
- Every rostered member of the **Winning Group** receives one **48-hour delayed-submission privilege**.
- The Winning Person belongs to the Winning Group and receives both benefits.

The 48-hour privilege applies to one instructor-designated eligible individual homework submission. It does not apply to group assignments, project milestones, project deliverables, presentations, examinations, or the final assessment.

### Homework Pass 免死金牌

Each Homework Pass is:

- Valid for one eligible **individual homework assignment**
- Not valid for group assignments
- Not valid for a team project, project milestone, project presentation, or project assessment
- Not valid for attendance, an examination, or the final individual assessment unless the instructor explicitly lists it as eligible
- May be used once during the course
- Produces the instructor-defined full-credit or excused treatment stated before the game
- No effect on required attendance or project contribution
- No cash value and not transferable
- Eligibility, grading treatment, and redemption deadline are announced before the game starts



### Collaboration-risk safeguard

The final-question rewards may encourage teams to withhold a strong question until late in the game. To preserve class-wide collaboration:

- The tool timestamps all proposed questions, including queued questions not yet asked.
- If the decisive question duplicates an earlier valid queued proposal, the original proposing group is the Winning Group.
- The original named spokesperson for that proposal is the Winning Person.
- A question that was deliberately withheld cannot enter ahead of already queued groups.
- Groups receive information-gain feedback before submission so strong questions are valuable throughout the game, not only at the end.
- The instructor may recognize the highest-information question separately from the final question.
- Every group benefits if the class reaches the theoretical-limit reward, or miss by one.

---



## 13. Game rules and safeguards

- Students are told from the beginning that exactly two hidden TAs are present.
- TA identities are revealed before the game ends.
- The TAs do not lie about personal history, city, hobby, credentials, or course interests.
- Questions must refer to public graph data or well-defined node sets.
- Public accusations, invasive questions, and interrogation are not allowed.
- No student is eliminated or removed from participation.
- No private networking notes are exposed.
- Game performance does not affect participation grades.
- A student's perceived intelligence, confidence, age, or sociability is not valid evidence.
- The instructor may reject questions that create discomfort or reveal sensitive attributes.
- Accessibility accommodations may modify the spokesperson and timing requirements.
- The reward rules are published before the game and applied consistently.

---



## 14. Connection to agent architecture

The game models a simple agent loop:

```text
State
Remaining candidate TA pairs
        ↓
Policy
Choose a question with high expected information gain
        ↓
Action
Ask the instructor a valid Yes/No question
        ↓
Observation
Receive the instructor's answer
        ↓
State update
Eliminate inconsistent candidate pairs
        ↓
Termination check
One pair remains or budget expires
```

The random groups act as parallel proposal generators. The classroom queue is the orchestrator. The instructor is the trusted external information source. The classroom tool maintains state, verifies predicates, calculates information gain, and prevents redundant actions.

This makes the icebreaker simultaneously:

- A class community activity
- A combinatorial search exercise
- A graph-reasoning exercise
- A lesson in information gain
- A practical demonstration of agent architecture

---



## 15. MVP feature requirements



### Student/group interface

- Mandatory full-screen rules and acknowledgement
- Persistent Rules button and chatbox-only reminder
- Random grouping into teams of 4–6
- Group role display
- Shared graph filters
- Proposed-question editor
- Instructor-addressed group chatbox; no student-to-student investigative messaging
- Branch-size and balance preview
- Raise Question button
- Queue, Ready, Cooldown, and Pass states
- Group hypothesis notes
- Final pair submission



### Classroom display

- Pre-game rules screen and in-game rules reminder
- Count-up elapsed-time clock; never count down
- Question count remains the primary progress measure
- Global question budget
- Candidate-pair count
- Automatic partial reveal when one student appears in every remaining pair
- Remaining TA 2 candidate count and dynamic lower bound
- Question history and reduction percentage
- Connectivity graph with multiple dimensions
- Per-student graph exploration by city, hobby, learning goal, and graph properties
- Active group and queue
- Winning Person and Winning Group animation
- Current reward tier
- TA reveal and debrief summary



### Instructor interface

- Rules display, acknowledgement status, pause, and redisplay controls
- Secret role configuration
- Question validation
- Yes/No answer control
- Candidate-space update
- Queue and cooldown management
- Undo and correction
- Reward attribution
- Reveal controls



### Analytics after the game

- Reduction achieved by every question
- Strongest and weakest questions
- Total questions used
- Number of redundant questions avoided
- Candidate-space trajectory
- Which graph dimensions were most useful
- Contribution by group
- Whether the final question was genuinely decisive

---



## 16. Recommended default configuration

```text
Duration: 15 minutes
Hidden TAs: 2
Group size: 4–6, randomly assigned
Answer authority: Instructor only
Instructor-only feature: Private Answer Box
Student view: Interactive public graph with no Answer Box
Question channel: Classroom-tool chatbox addressed to instructor only
Offline investigation: Prohibited, including direct questions, WeChat, and side channels
Rules acknowledgement: Required before graph access
Question type: Yes/No
Question budget: max(pair lower bound + 3, two-stage lower bound + 1), maximum 15
Cooldown: No consecutive questions; one question per group per round
Free hint: Maximize reduction of the remaining search space
Public data: Connectivity, city, hobby, learning goal
Private data: Hidden
Timer: Count up from 00:00 throughout the search; never count down
Primary progress measure: Questions used versus theoretical benchmark
Win condition: Both TA identities are logically certain
Theoretical-limit reward: Every student receives one Homework Pass
Above-limit individual reward: Winning Person receives one Homework Pass
Above-limit group reward: Winning Group receives a 48-hour delayed-submission privilege
Reward scope: Individual homework only; excludes group assignments and projects
Reveal: Mandatory before the end of the session
```

---



## Appendix A. Mathematical reasoning for partial TA revelation



### A.1 Track possible pairs, not individual suspects

The tool maintains a set P of possible unordered TA pairs. Initially, with n students:


|P|=\binom{n}{2}


For 60 students:


\binom{60}{2}=1{,}770


After every valid Yes/No answer, the tool keeps every pair consistent with that answer and removes every inconsistent pair.

The hidden real pair determines which answer the instructor gives. It does **not** allow the tool to remove other pairs that are still logically consistent with the public answer.

### A.2 Example: “Is at least one TA in this group?”

Let S be a selected group of 18 students in a 60-student class. The class asks:

> Is at least one hidden TA in S?

If the answer is **No**, both TAs must be among the other 42 students:


\binom{42}{2}=861


pairs remain.

If the answer is **Yes**, two kinds of pairs remain:

1. Both TAs are inside S:


\binom{18}{2}=153


1. Exactly one TA is inside S:


18 \times 42=756


Therefore:


153+756=909


pairs remain.


| Instructor answer | Remaining candidate pairs |
| ----------------- | ------------------------- |
| No                | 861                       |
| Yes               | 909                       |


The split is close to 50/50, so the question has high worst-case information value.

### A.3 What if Yes is true only because one TA is in the group?

Suppose the real hidden TAs are Alex and Bob:

- Alex is inside S
- Bob is outside S

The instructor answers **Yes**. However, the class does not know whether exactly one or both TAs are in S. The tool must therefore retain all 909 pairs:

- 153 pairs with both TAs inside S
- 756 pairs with exactly one TA inside S

The private fact that the real answer is caused by Alex alone cannot be used until later public answers logically establish it.

### A.4 Detecting that one TA has become certain

One TA is logically identified when the same person appears in every remaining pair:


\bigcap_{p\in P}p \neq \varnothing


Example:

```text
(Alex, Chen)
(Alex, Divya)
(Alex, Fatima)
(Alex, Ming)
```

Alex appears in every remaining pair, so the instructor reveals Alex as TA 1.

The remaining problem is no longer a pair search. The tool constructs:


R=x:Alex,x\in P


Here:

```text
R = {Chen, Divya, Fatima, Ming}
```

Only four possible identities remain for TA 2.

### A.5 How an earlier group question behaves after TA 1 is revealed

Return to the earlier question:

> Is at least one TA in S?

Assume its answer was Yes.

#### Case 1: Revealed TA 1 is inside S

TA 1 already satisfies “at least one TA is in S.” The earlier Yes answer imposes no additional restriction on TA 2.

TA 2 may be inside or outside S.

#### Case 2: Revealed TA 1 is outside S

Because the earlier answer was Yes and TA 1 is outside, TA 2 must be inside S.

#### Case 3: Earlier answer was No

Neither TA can be in S. If TA 1 is outside S, TA 2 must also be outside S.

#### Case 4: Earlier answer was No but revealed TA 1 is inside S

The evidence is inconsistent. The tool should stop and flag a likely instructor-entry error, graph-snapshot mismatch, or incorrectly normalized question.


| Earlier answer | Revealed TA 1 location | Restriction on TA 2               |
| -------------- | ---------------------- | --------------------------------- |
| Yes            | Inside S               | No restriction from this question |
| Yes            | Outside S              | TA 2 must be inside S             |
| No             | Outside S              | TA 2 must be outside S            |
| No             | Inside S               | Inconsistent state                |




### A.6 Similar-looking questions carry different information

These questions are not equivalent:

#### At least one

> Is at least one TA in S?

If the revealed TA is already inside S, this question gives no information about TA 2.

#### Exactly one

> Is exactly one TA in S?

If the answer is Yes:

- TA 1 inside S means TA 2 must be outside
- TA 1 outside S means TA 2 must be inside



#### Both

> Are both TAs in S?

If the answer is Yes and TA 1 is later revealed inside S, TA 2 must be another member of S.

The student tool should require groups to specify **at least one**, **exactly one**, or **both** precisely.

### A.7 Mathematics after TA 1 is revealed

If m=|R| possible identities remain for TA 2, the best-case lower bound for additional binary questions is:


\left\lceil\log_2 m\right\rceil



| Possible TA 2 identities | Minimum additional questions |
| ------------------------ | ---------------------------- |
| 2                        | 1                            |
| 3–4                      | 2                            |
| 5–8                      | 3                            |
| 9–16                     | 4                            |
| 17–32                    | 5                            |
| 33–64                    | 6                            |
| 65–79                    | 7                            |


If 23 candidates remain:


\left\lceil\log_2 23\right\rceil=5


A strong next question selects approximately half:

> Is TA 2 among these 11 candidates?

After TA 1 is revealed, the tool should encourage groups to ask directly about TA 2 rather than continue using “at least one TA” language.

### A.8 Guaranteed-answer warning

Suppose Alex is revealed as TA 1 and Alex belongs to selected set S. The question:

> Is at least one TA in S?

is guaranteed to receive Yes regardless of TA 2. It has zero information value.

The student tool should warn:

> **Guaranteed Yes:** the revealed TA is already in this set. This question would eliminate zero candidates.

The group may revise the draft before raising it. If it raises the question and the instructor invalidates it, the committed turn still counts.

### A.9 Overall theoretical limit versus a realized path

Before any questions, the pair-search lower bound is:


L=\left\lceil\log_2\binom{n}{2}\right\rceil


For 60 students:


L=\left\lceil\log_2 1770\right\rceil=11


If TA 1 becomes certain after q_1 committed questions and m candidates remain for TA 2, the remaining path requires at least:


q_1+\left\lceil\log_2 m\right\rceil


total questions along that path.

An unbalanced strategy can get lucky and reveal one TA unusually early on one answer path. Other answer paths must then be longer. No binary decision strategy can guarantee distinguishing every one of the 1,770 initial pairs in fewer than 11 questions.

### A.10 Effect of an invalidated question

Let the current candidate space contain N pairs. If the instructor marks a committed question Invalid:


N_{\text{after}}=N_{\text{before}}


Its candidate-space reduction is:


0


and its information gain is:


\log_2 N-\log_2 N=0


However, the global committed-turn count increases by one. Therefore, an invalidated question can cause the class to miss the theoretical-limit reward even though it changes none of the underlying mathematics.

Question history should record:

```text
Status: Invalid
Answer: —
Candidate pairs before: N
Candidate pairs after: N
Reduction: 0%
Turn counted: Yes
```
