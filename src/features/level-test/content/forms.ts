import type {
  CefrLevel,
  LevelTestMode,
  LevelTestPartKey,
  LevelTestPromptPayload,
} from "@/types/domain";

export interface LevelTestPartMeta {
  key: LevelTestPartKey;
  order: number;
  shortTitle: string;
  title: string;
  subtitle: string;
  skillTested: string;
  estimatedLabel: string;
}

export const LEVEL_TEST_PARTS_META: Record<LevelTestPartKey, LevelTestPartMeta> = {
  read_aloud: {
    key: "read_aloud",
    order: 0,
    shortTitle: "Read Aloud",
    title: "Part 1 · Read Aloud",
    subtitle: "Read a short graduated passage aloud clearly and naturally.",
    skillTested: "Pronunciation, word stress, rhythm & clarity",
    estimatedLabel: "~1 min",
  },
  listen_repeat: {
    key: "listen_repeat",
    order: 1,
    shortTitle: "Listen & Repeat",
    title: "Part 2 · Listen & Repeat",
    subtitle: "Listen to 4 sentences from A2 to C1 and repeat each verbatim.",
    skillTested: "Grammar parsing, intonation & working memory",
    estimatedLabel: "~1.5 min",
  },
  quick_fire: {
    key: "quick_fire",
    order: 2,
    shortTitle: "Quick-Fire Q&A",
    title: "Part 3 · Quick-Fire Responses",
    subtitle: "Answer 3 escalating questions spontaneously after hearing each one.",
    skillTested: "Reaction speed, listening & conversational fluency",
    estimatedLabel: "~2 min",
  },
  long_turn: {
    key: "long_turn",
    order: 3,
    shortTitle: "Long Turn",
    title: "Part 4 · Structured Long Turn",
    subtitle: "Prepare for 30 seconds, then speak continuously for 90 seconds covering all 3 points.",
    skillTested: "Sustained fluency, grammar accuracy, structure & vocabulary",
    estimatedLabel: "~2 min",
  },
  listen_summarize: {
    key: "listen_summarize",
    order: 4,
    shortTitle: "Summarize",
    title: "Part 5 · Listen & Summarize",
    subtitle: "Listen to a 40-second mini-talk and summarize the key ideas in your own words.",
    skillTested: "Listening comprehension, paraphrasing & synthesis",
    estimatedLabel: "~1.5 min",
  },
};

export interface CuratedTestItemSpec {
  partKey: LevelTestPartKey;
  partOrder: number;
  itemIndex: number;
  targetCefr: CefrLevel;
  payload: LevelTestPromptPayload;
  /** Included in Quick Level Check mode (3 min). */
  inQuickMode: boolean;
}

export interface CuratedLevelTestForm {
  id: "form-a" | "form-b" | "form-c" | "form-d";
  label: string;
  theme: string;
  items: readonly CuratedTestItemSpec[];
}

/**
 * 4 curated, CEFR-balanced speaking assessment forms (Form A–D) that rotate automatically
 * across retakes so learners always face unseen passages, sentences, questions, and talks.
 */
export const CURATED_LEVEL_TEST_FORMS: readonly CuratedLevelTestForm[] = [
  // ==========================================================================
  // FORM A — Modern Life, Cities & Work
  // ==========================================================================
  {
    id: "form-a",
    label: "Form A",
    theme: "Modern Life & Technology",
    items: [
      {
        partKey: "read_aloud",
        partOrder: 0,
        itemIndex: 0,
        targetCefr: "B2",
        inQuickMode: true,
        payload: {
          title: "Read Aloud Passage",
          instruction:
            "Read both paragraphs aloud at a steady, natural pace. Focus on clear endings, smooth phrasing, and natural stress.",
          promptText:
            "Every morning, thousands of commuters cross the city bridge on foot, by bicycle, or on crowded trains. Although most people check their phones along the way, many say those quiet twenty minutes help them prepare for the day ahead.\n\nMeanwhile, urban planners are rethinking how neighborhoods should be designed. Rather than prioritizing wide highways, several municipalities now invest in shaded walkways, reliable public transit, and mixed-use squares that encourage spontaneous community interaction.",
          referenceText:
            "Every morning, thousands of commuters cross the city bridge on foot, by bicycle, or on crowded trains. Although most people check their phones along the way, many say those quiet twenty minutes help them prepare for the day ahead. Meanwhile, urban planners are rethinking how neighborhoods should be designed. Rather than prioritizing wide highways, several municipalities now invest in shaded walkways, reliable public transit, and mixed-use squares that encourage spontaneous community interaction.",
          prepSeconds: 15,
          recordSeconds: 50,
        },
      },
      {
        partKey: "listen_repeat",
        partOrder: 1,
        itemIndex: 0,
        targetCefr: "A2",
        inQuickMode: true,
        payload: {
          audioKey: "lr_0",
          title: "Sentence 1 of 4",
          instruction: "Listen carefully, then repeat the exact sentence aloud.",
          promptText: "Listen to the sentence, then repeat it word for word.",
          audioScript: "We usually meet at the coffee shop near the station on Friday mornings.",
          referenceText: "We usually meet at the coffee shop near the station on Friday mornings.",
          hideTextDuringAudio: true,
          maxReplays: 1,
          prepSeconds: 0,
          recordSeconds: 12,
        },
      },
      {
        partKey: "listen_repeat",
        partOrder: 1,
        itemIndex: 1,
        targetCefr: "B1",
        inQuickMode: true,
        payload: {
          audioKey: "lr_1",
          title: "Sentence 2 of 4",
          instruction: "Listen carefully, then repeat the exact sentence aloud.",
          promptText: "Listen to the sentence, then repeat it word for word.",
          audioScript:
            "Even though the weather forecast looked terrible, our outdoor workshop went surprisingly well.",
          referenceText:
            "Even though the weather forecast looked terrible, our outdoor workshop went surprisingly well.",
          hideTextDuringAudio: true,
          maxReplays: 1,
          prepSeconds: 0,
          recordSeconds: 14,
        },
      },
      {
        partKey: "listen_repeat",
        partOrder: 1,
        itemIndex: 2,
        targetCefr: "B2",
        inQuickMode: true,
        payload: {
          audioKey: "lr_2",
          title: "Sentence 3 of 4",
          instruction: "Listen carefully, then repeat the exact sentence aloud.",
          promptText: "Listen to the sentence, then repeat it word for word.",
          audioScript:
            "Had the team communicated the deadline earlier, we could have avoided revising the entire proposal.",
          referenceText:
            "Had the team communicated the deadline earlier, we could have avoided revising the entire proposal.",
          hideTextDuringAudio: true,
          maxReplays: 1,
          prepSeconds: 0,
          recordSeconds: 16,
        },
      },
      {
        partKey: "listen_repeat",
        partOrder: 1,
        itemIndex: 3,
        targetCefr: "C1",
        inQuickMode: true,
        payload: {
          audioKey: "lr_3",
          title: "Sentence 4 of 4",
          instruction: "Listen carefully, then repeat the exact sentence aloud.",
          promptText: "Listen to the sentence, then repeat it word for word.",
          audioScript:
            "What distinguishes sustainable innovation from passing hype is whether ordinary users genuinely rely on it years later.",
          referenceText:
            "What distinguishes sustainable innovation from passing hype is whether ordinary users genuinely rely on it years later.",
          hideTextDuringAudio: true,
          maxReplays: 1,
          prepSeconds: 0,
          recordSeconds: 18,
        },
      },
      {
        partKey: "quick_fire",
        partOrder: 2,
        itemIndex: 0,
        targetCefr: "B1",
        inQuickMode: false,
        payload: {
          audioKey: "qf_0",
          title: "Question 1 of 3 · Everyday",
          instruction: "Listen to the question, take 5 seconds to think, and answer naturally.",
          promptText:
            "What is one part of your daily routine that you really look forward to, and why?",
          audioScript:
            "What is one part of your daily routine that you really look forward to, and why?",
          hideTextDuringAudio: false,
          maxReplays: 1,
          prepSeconds: 5,
          recordSeconds: 30,
        },
      },
      {
        partKey: "quick_fire",
        partOrder: 2,
        itemIndex: 1,
        targetCefr: "B2",
        inQuickMode: false,
        payload: {
          audioKey: "qf_1",
          title: "Question 2 of 3 · Compare & Explain",
          instruction: "Listen to the question, take 5 seconds to think, and explain your view.",
          promptText:
            "Do you think remote work makes people more productive than working in an office, or does it depend on the person?",
          audioScript:
            "Do you think remote work makes people more productive than working in an office, or does it depend on the person?",
          hideTextDuringAudio: false,
          maxReplays: 1,
          prepSeconds: 5,
          recordSeconds: 35,
        },
      },
      {
        partKey: "quick_fire",
        partOrder: 2,
        itemIndex: 2,
        targetCefr: "C1",
        inQuickMode: false,
        payload: {
          audioKey: "qf_2",
          title: "Question 3 of 3 · Abstract",
          instruction: "Listen to the question, take 5 seconds to think, and give a nuanced answer.",
          promptText:
            "When governments adopt automated systems to make public decisions, what risks should they guard against most carefully?",
          audioScript:
            "When governments adopt automated systems to make public decisions, what risks should they guard against most carefully?",
          hideTextDuringAudio: false,
          maxReplays: 1,
          prepSeconds: 5,
          recordSeconds: 35,
        },
      },
      {
        partKey: "long_turn",
        partOrder: 3,
        itemIndex: 0,
        targetCefr: "B2",
        inQuickMode: true,
        payload: {
          title: "Structured Long Turn",
          instruction:
            "You have 30 seconds to organize your thoughts (optional notes below), then speak continuously for 90 seconds covering all 3 bullet points.",
          promptText:
            "Talk about a technology or digital habit that has significantly changed how people live or work in the past decade.",
          bulletPoints: [
            "Describe what changed and give a concrete example from everyday life.",
            "Weigh both the biggest benefits and at least one unexpected drawback.",
            "Predict how people will manage or adapt to this change over the next ten years.",
          ],
          prepSeconds: 30,
          recordSeconds: 90,
        },
      },
      {
        partKey: "listen_summarize",
        partOrder: 4,
        itemIndex: 0,
        targetCefr: "B2",
        inQuickMode: false,
        payload: {
          audioKey: "ls_0",
          title: "Listen & Summarize · Mini-Talk",
          instruction:
            "Listen carefully to the 40-second talk (the script is hidden). Then summarize the main points in your own words and share a brief takeaway.",
          promptText:
            "Summarize the speaker's main points about why short breaks improve learning, and add one brief takeaway of your own.",
          audioScript:
            "Many students assume that studying for three hours straight is the fastest way to master a new skill. Yet cognitive research points in the opposite direction. When we pause for just five to ten minutes every half hour, the brain quietly replays fresh patterns in the background, strengthening memory far better than non-stop cramming. Equally important is what we do during the break. Scrolling through rapid social media feeds keeps attention overloaded, whereas stepping away from screens—taking a brief walk, stretching, or staring out a window—lets mental fatigue reset before the next focused session.",
          expectedIdeas: [
            "Studying continuously for hours is less effective than taking regular short breaks.",
            "Short pauses let the brain replay patterns and consolidate memory.",
            "Scrolling on social media during breaks still overloads attention.",
            "Screen-free breaks like walking or stretching genuinely reset mental focus.",
          ],
          hideTextDuringAudio: true,
          maxReplays: 1,
          prepSeconds: 15,
          recordSeconds: 55,
        },
      },
    ],
  },

  // ==========================================================================
  // FORM B — Travel, Culture & Learning
  // ==========================================================================
  {
    id: "form-b",
    label: "Form B",
    theme: "Travel, Culture & Learning",
    items: [
      {
        partKey: "read_aloud",
        partOrder: 0,
        itemIndex: 0,
        targetCefr: "B2",
        inQuickMode: true,
        payload: {
          title: "Read Aloud Passage",
          instruction:
            "Read both paragraphs aloud at a steady, natural pace. Pay attention to phrasing, rhythm, and crisp consonant clusters.",
          promptText:
            "Traveling to an unfamiliar region often changes how we notice small details. From the scent of fresh bread at dawn to the rhythm of street markets, stepping outside our usual habits makes ordinary moments feel vivid again.\n\nOver the past decade, however, popular destinations have struggled with seasonal overcrowding. Consequently, tourism boards increasingly promote shoulder-season visits and regional crafts, hoping to distribute economic benefits more equitably while preserving local heritage.",
          referenceText:
            "Traveling to an unfamiliar region often changes how we notice small details. From the scent of fresh bread at dawn to the rhythm of street markets, stepping outside our usual habits makes ordinary moments feel vivid again. Over the past decade, however, popular destinations have struggled with seasonal overcrowding. Consequently, tourism boards increasingly promote shoulder-season visits and regional crafts, hoping to distribute economic benefits more equitably while preserving local heritage.",
          prepSeconds: 15,
          recordSeconds: 50,
        },
      },
      {
        partKey: "listen_repeat",
        partOrder: 1,
        itemIndex: 0,
        targetCefr: "A2",
        inQuickMode: true,
        payload: {
          audioKey: "lr_0",
          title: "Sentence 1 of 4",
          instruction: "Listen carefully, then repeat the exact sentence aloud.",
          promptText: "Listen to the sentence, then repeat it word for word.",
          audioScript: "My sister booked two window seats on the early train to the coast.",
          referenceText: "My sister booked two window seats on the early train to the coast.",
          hideTextDuringAudio: true,
          maxReplays: 1,
          prepSeconds: 0,
          recordSeconds: 12,
        },
      },
      {
        partKey: "listen_repeat",
        partOrder: 1,
        itemIndex: 1,
        targetCefr: "B1",
        inQuickMode: true,
        payload: {
          audioKey: "lr_1",
          title: "Sentence 2 of 4",
          instruction: "Listen carefully, then repeat the exact sentence aloud.",
          promptText: "Listen to the sentence, then repeat it word for word.",
          audioScript:
            "Learning a few polite phrases before visiting another country immediately makes conversations warmer.",
          referenceText:
            "Learning a few polite phrases before visiting another country immediately makes conversations warmer.",
          hideTextDuringAudio: true,
          maxReplays: 1,
          prepSeconds: 0,
          recordSeconds: 14,
        },
      },
      {
        partKey: "listen_repeat",
        partOrder: 1,
        itemIndex: 2,
        targetCefr: "B2",
        inQuickMode: true,
        payload: {
          audioKey: "lr_2",
          title: "Sentence 3 of 4",
          instruction: "Listen carefully, then repeat the exact sentence aloud.",
          promptText: "Listen to the sentence, then repeat it word for word.",
          audioScript:
            "Not only did the museum expand its evening hours, but it also removed admission fees for students.",
          referenceText:
            "Not only did the museum expand its evening hours, but it also removed admission fees for students.",
          hideTextDuringAudio: true,
          maxReplays: 1,
          prepSeconds: 0,
          recordSeconds: 16,
        },
      },
      {
        partKey: "listen_repeat",
        partOrder: 1,
        itemIndex: 3,
        targetCefr: "C1",
        inQuickMode: true,
        payload: {
          audioKey: "lr_3",
          title: "Sentence 4 of 4",
          instruction: "Listen carefully, then repeat the exact sentence aloud.",
          promptText: "Listen to the sentence, then repeat it word for word.",
          audioScript:
            "Cultural traditions rarely vanish overnight; instead, they evolve gradually as younger generations reinterpret them for modern life.",
          referenceText:
            "Cultural traditions rarely vanish overnight; instead, they evolve gradually as younger generations reinterpret them for modern life.",
          hideTextDuringAudio: true,
          maxReplays: 1,
          prepSeconds: 0,
          recordSeconds: 18,
        },
      },
      {
        partKey: "quick_fire",
        partOrder: 2,
        itemIndex: 0,
        targetCefr: "B1",
        inQuickMode: false,
        payload: {
          audioKey: "qf_0",
          title: "Question 1 of 3 · Everyday",
          instruction: "Listen to the question, take 5 seconds to think, and answer naturally.",
          promptText:
            "If you could spend a long weekend anywhere—either somewhere new or a favorite spot—where would you go?",
          audioScript:
            "If you could spend a long weekend anywhere—either somewhere new or a favorite spot—where would you go?",
          hideTextDuringAudio: false,
          maxReplays: 1,
          prepSeconds: 5,
          recordSeconds: 30,
        },
      },
      {
        partKey: "quick_fire",
        partOrder: 2,
        itemIndex: 1,
        targetCefr: "B2",
        inQuickMode: false,
        payload: {
          audioKey: "qf_1",
          title: "Question 2 of 3 · Compare & Explain",
          instruction: "Listen to the question, take 5 seconds to think, and explain your view.",
          promptText:
            "Why do some people prefer learning practical skills through trial and error rather than formal classes?",
          audioScript:
            "Why do some people prefer learning practical skills through trial and error rather than formal classes?",
          hideTextDuringAudio: false,
          maxReplays: 1,
          prepSeconds: 5,
          recordSeconds: 35,
        },
      },
      {
        partKey: "quick_fire",
        partOrder: 2,
        itemIndex: 2,
        targetCefr: "C1",
        inQuickMode: false,
        payload: {
          audioKey: "qf_2",
          title: "Question 3 of 3 · Abstract",
          instruction: "Listen to the question, take 5 seconds to think, and give a nuanced answer.",
          promptText:
            "As English becomes more widespread globally, how can societies balance international connectivity with protecting minority languages?",
          audioScript:
            "As English becomes more widespread globally, how can societies balance international connectivity with protecting minority languages?",
          hideTextDuringAudio: false,
          maxReplays: 1,
          prepSeconds: 5,
          recordSeconds: 35,
        },
      },
      {
        partKey: "long_turn",
        partOrder: 3,
        itemIndex: 0,
        targetCefr: "B2",
        inQuickMode: true,
        payload: {
          title: "Structured Long Turn",
          instruction:
            "You have 30 seconds to organize your thoughts, then speak continuously for 90 seconds covering all 3 bullet points.",
          promptText:
            "Talk about a skill or subject you had to learn as an adult or teenager that turned out to be harder—or more rewarding—than you expected.",
          bulletPoints: [
            "Explain what the skill was and what motivated you to start learning it.",
            "Describe the main obstacle you faced and the strategy that helped you push through.",
            "Reflect on how learning it changed your confidence or approach to future challenges.",
          ],
          prepSeconds: 30,
          recordSeconds: 90,
        },
      },
      {
        partKey: "listen_summarize",
        partOrder: 4,
        itemIndex: 0,
        targetCefr: "B2",
        inQuickMode: false,
        payload: {
          audioKey: "ls_0",
          title: "Listen & Summarize · Mini-Talk",
          instruction:
            "Listen carefully to the 40-second talk (the script is hidden). Then summarize the main points in your own words and share a brief takeaway.",
          promptText:
            "Summarize the speaker's main points about why public libraries remain valuable today, and add one brief takeaway of your own.",
          audioScript:
            "With millions of e-books and articles available online, some critics once predicted that public libraries would quickly disappear. In reality, many cities have seen library visits grow. Libraries are no longer just quiet rooms for borrowing printed novels; they have transformed into accessible community hubs offering free internet, quiet workspaces, language clubs, and workshops for all ages. Crucially, they remain one of the very few indoor public spaces where anyone can stay, learn, and connect with neighbors without being expected to buy anything.",
          expectedIdeas: [
            "Despite digital books, public library visits have grown rather than vanished.",
            "Modern libraries evolved into community hubs with workspaces, internet, and workshops.",
            "They serve people across all age groups.",
            "They are rare indoor public spaces where anyone is welcome without paying.",
          ],
          hideTextDuringAudio: true,
          maxReplays: 1,
          prepSeconds: 15,
          recordSeconds: 55,
        },
      },
    ],
  },

  // ==========================================================================
  // FORM C — Health, Habits & Decision Making
  // ==========================================================================
  {
    id: "form-c",
    label: "Form C",
    theme: "Health, Habits & Decisions",
    items: [
      {
        partKey: "read_aloud",
        partOrder: 0,
        itemIndex: 0,
        targetCefr: "B2",
        inQuickMode: true,
        payload: {
          title: "Read Aloud Passage",
          instruction:
            "Read both paragraphs aloud at a natural, conversational pace with clear articulation.",
          promptText:
            "Building a healthier routine rarely depends on dramatic overnight changes. Most coaches notice that people stick with modest habits—such as drinking water before breakfast or walking after dinner—much longer than strict plans.\n\nPsychologists call this compounding consistency. When an action requires minimal willpower to initiate, it gradually becomes automatic, freeing up cognitive energy for more demanding goals throughout the week.",
          referenceText:
            "Building a healthier routine rarely depends on dramatic overnight changes. Most coaches notice that people stick with modest habits—such as drinking water before breakfast or walking after dinner—much longer than strict plans. Psychologists call this compounding consistency. When an action requires minimal willpower to initiate, it gradually becomes automatic, freeing up cognitive energy for more demanding goals throughout the week.",
          prepSeconds: 15,
          recordSeconds: 50,
        },
      },
      {
        partKey: "listen_repeat",
        partOrder: 1,
        itemIndex: 0,
        targetCefr: "A2",
        inQuickMode: true,
        payload: {
          audioKey: "lr_0",
          title: "Sentence 1 of 4",
          instruction: "Listen carefully, then repeat the exact sentence aloud.",
          promptText: "Listen to the sentence, then repeat it word for word.",
          audioScript: "He decided to cook dinner at home instead of ordering fast food.",
          referenceText: "He decided to cook dinner at home instead of ordering fast food.",
          hideTextDuringAudio: true,
          maxReplays: 1,
          prepSeconds: 0,
          recordSeconds: 12,
        },
      },
      {
        partKey: "listen_repeat",
        partOrder: 1,
        itemIndex: 1,
        targetCefr: "B1",
        inQuickMode: true,
        payload: {
          audioKey: "lr_1",
          title: "Sentence 2 of 4",
          instruction: "Listen carefully, then repeat the exact sentence aloud.",
          promptText: "Listen to the sentence, then repeat it word for word.",
          audioScript:
            "Getting seven hours of regular sleep makes it much easier to stay patient under stress.",
          referenceText:
            "Getting seven hours of regular sleep makes it much easier to stay patient under stress.",
          hideTextDuringAudio: true,
          maxReplays: 1,
          prepSeconds: 0,
          recordSeconds: 14,
        },
      },
      {
        partKey: "listen_repeat",
        partOrder: 1,
        itemIndex: 2,
        targetCefr: "B2",
        inQuickMode: true,
        payload: {
          audioKey: "lr_2",
          title: "Sentence 3 of 4",
          instruction: "Listen carefully, then repeat the exact sentence aloud.",
          promptText: "Listen to the sentence, then repeat it word for word.",
          audioScript:
            "The doctor recommended reducing late-night caffeine, which noticeably improved both her energy and concentration.",
          referenceText:
            "The doctor recommended reducing late-night caffeine, which noticeably improved both her energy and concentration.",
          hideTextDuringAudio: true,
          maxReplays: 1,
          prepSeconds: 0,
          recordSeconds: 16,
        },
      },
      {
        partKey: "listen_repeat",
        partOrder: 1,
        itemIndex: 3,
        targetCefr: "C1",
        inQuickMode: true,
        payload: {
          audioKey: "lr_3",
          title: "Sentence 4 of 4",
          instruction: "Listen carefully, then repeat the exact sentence aloud.",
          promptText: "Listen to the sentence, then repeat it word for word.",
          audioScript:
            "Rather than relying on sheer motivation, designing your surrounding environment subtly nudges you toward better choices.",
          referenceText:
            "Rather than relying on sheer motivation, designing your surrounding environment subtly nudges you toward better choices.",
          hideTextDuringAudio: true,
          maxReplays: 1,
          prepSeconds: 0,
          recordSeconds: 18,
        },
      },
      {
        partKey: "quick_fire",
        partOrder: 2,
        itemIndex: 0,
        targetCefr: "B1",
        inQuickMode: false,
        payload: {
          audioKey: "qf_0",
          title: "Question 1 of 3 · Everyday",
          instruction: "Listen to the question, take 5 seconds to think, and answer naturally.",
          promptText: "What do you usually do to unwind after a particularly busy or tiring day?",
          audioScript: "What do you usually do to unwind after a particularly busy or tiring day?",
          hideTextDuringAudio: false,
          maxReplays: 1,
          prepSeconds: 5,
          recordSeconds: 30,
        },
      },
      {
        partKey: "quick_fire",
        partOrder: 2,
        itemIndex: 1,
        targetCefr: "B2",
        inQuickMode: false,
        payload: {
          audioKey: "qf_1",
          title: "Question 2 of 3 · Compare & Explain",
          instruction: "Listen to the question, take 5 seconds to think, and explain your view.",
          promptText:
            "Why is it often harder to maintain a new habit during the third week than during the first few days?",
          audioScript:
            "Why is it often harder to maintain a new habit during the third week than during the first few days?",
          hideTextDuringAudio: false,
          maxReplays: 1,
          prepSeconds: 5,
          recordSeconds: 35,
        },
      },
      {
        partKey: "quick_fire",
        partOrder: 2,
        itemIndex: 2,
        targetCefr: "C1",
        inQuickMode: false,
        payload: {
          audioKey: "qf_2",
          title: "Question 3 of 3 · Abstract",
          instruction: "Listen to the question, take 5 seconds to think, and give a nuanced answer.",
          promptText:
            "When faced with too many choices—from career paths to consumer products—why can abundance sometimes reduce satisfaction?",
          audioScript:
            "When faced with too many choices—from career paths to consumer products—why can abundance sometimes reduce satisfaction?",
          hideTextDuringAudio: false,
          maxReplays: 1,
          prepSeconds: 5,
          recordSeconds: 35,
        },
      },
      {
        partKey: "long_turn",
        partOrder: 3,
        itemIndex: 0,
        targetCefr: "B2",
        inQuickMode: true,
        payload: {
          title: "Structured Long Turn",
          instruction:
            "You have 30 seconds to organize your thoughts, then speak continuously for 90 seconds covering all 3 bullet points.",
          promptText:
            "Discuss an important decision you or someone you know had to make when there was no obvious right answer.",
          bulletPoints: [
            "Explain the situation and the main options that were on the table.",
            "Describe how the decision was reached and what trade-offs had to be accepted.",
            "Evaluate what that experience taught you about making good decisions under uncertainty.",
          ],
          prepSeconds: 30,
          recordSeconds: 90,
        },
      },
      {
        partKey: "listen_summarize",
        partOrder: 4,
        itemIndex: 0,
        targetCefr: "B2",
        inQuickMode: false,
        payload: {
          audioKey: "ls_0",
          title: "Listen & Summarize · Mini-Talk",
          instruction:
            "Listen carefully to the 40-second talk (the script is hidden). Then summarize the main points in your own words and share a brief takeaway.",
          promptText:
            "Summarize the speaker's main points about why spending time in urban parks helps mental health, and add one brief takeaway of your own.",
          audioScript:
            "You do not need a weekend hike in the mountains to experience the calming benefits of nature. Researchers studying city residents found that spending even twenty minutes in a neighborhood park noticeably lowers stress hormones and heart rate. One reason is what psychologists call soft fascination: rustling leaves, birdsong, and shifting sunlight gently hold our attention without demanding effort, unlike traffic noise or glowing notifications. Cities that plant trees along everyday streets therefore deliver measurable health benefits to residents who may never have time for distant national parks.",
          expectedIdeas: [
            "Even 20 minutes in a local city park lowers stress hormones and heart rate.",
            "Natural sights and sounds create 'soft fascination' that restores attention gently.",
            "Unlike traffic or screens, nature does not demand exhausting effort.",
            "Planting street trees brings health benefits directly into daily urban life.",
          ],
          hideTextDuringAudio: true,
          maxReplays: 1,
          prepSeconds: 15,
          recordSeconds: 55,
        },
      },
    ],
  },

  // ==========================================================================
  // FORM D — Communication, Creativity & Collaboration
  // ==========================================================================
  {
    id: "form-d",
    label: "Form D",
    theme: "Communication & Creativity",
    items: [
      {
        partKey: "read_aloud",
        partOrder: 0,
        itemIndex: 0,
        targetCefr: "B2",
        inQuickMode: true,
        payload: {
          title: "Read Aloud Passage",
          instruction:
            "Read both paragraphs aloud smoothly and expressively, keeping a natural conversational rhythm.",
          promptText:
            "Good conversation is less about giving impressive speeches and more about asking thoughtful follow-up questions. People feel genuinely understood when a listener remembers a small detail and invites them to expand on it.\n\nIn collaborative workplaces, that same curiosity prevents costly misunderstandings. Teams that encourage respectful disagreement early in a project tend to uncover blind spots faster and produce far more resilient solutions.",
          referenceText:
            "Good conversation is less about giving impressive speeches and more about asking thoughtful follow-up questions. People feel genuinely understood when a listener remembers a small detail and invites them to expand on it. In collaborative workplaces, that same curiosity prevents costly misunderstandings. Teams that encourage respectful disagreement early in a project tend to uncover blind spots faster and produce far more resilient solutions.",
          prepSeconds: 15,
          recordSeconds: 50,
        },
      },
      {
        partKey: "listen_repeat",
        partOrder: 1,
        itemIndex: 0,
        targetCefr: "A2",
        inQuickMode: true,
        payload: {
          audioKey: "lr_0",
          title: "Sentence 1 of 4",
          instruction: "Listen carefully, then repeat the exact sentence aloud.",
          promptText: "Listen to the sentence, then repeat it word for word.",
          audioScript: "Please send me a quick message as soon as you arrive at the airport.",
          referenceText: "Please send me a quick message as soon as you arrive at the airport.",
          hideTextDuringAudio: true,
          maxReplays: 1,
          prepSeconds: 0,
          recordSeconds: 12,
        },
      },
      {
        partKey: "listen_repeat",
        partOrder: 1,
        itemIndex: 1,
        targetCefr: "B1",
        inQuickMode: true,
        payload: {
          audioKey: "lr_1",
          title: "Sentence 2 of 4",
          instruction: "Listen carefully, then repeat the exact sentence aloud.",
          promptText: "Listen to the sentence, then repeat it word for word.",
          audioScript:
            "Sharing a rough draft early usually saves everyone time because problems appear much sooner.",
          referenceText:
            "Sharing a rough draft early usually saves everyone time because problems appear much sooner.",
          hideTextDuringAudio: true,
          maxReplays: 1,
          prepSeconds: 0,
          recordSeconds: 14,
        },
      },
      {
        partKey: "listen_repeat",
        partOrder: 1,
        itemIndex: 2,
        targetCefr: "B2",
        inQuickMode: true,
        payload: {
          audioKey: "lr_2",
          title: "Sentence 3 of 4",
          instruction: "Listen carefully, then repeat the exact sentence aloud.",
          promptText: "Listen to the sentence, then repeat it word for word.",
          audioScript:
            "Although her presentation lasted barely ten minutes, the concrete stories she chose left a lasting impression.",
          referenceText:
            "Although her presentation lasted barely ten minutes, the concrete stories she chose left a lasting impression.",
          hideTextDuringAudio: true,
          maxReplays: 1,
          prepSeconds: 0,
          recordSeconds: 16,
        },
      },
      {
        partKey: "listen_repeat",
        partOrder: 1,
        itemIndex: 3,
        targetCefr: "C1",
        inQuickMode: true,
        payload: {
          audioKey: "lr_3",
          title: "Sentence 4 of 4",
          instruction: "Listen carefully, then repeat the exact sentence aloud.",
          promptText: "Listen to the sentence, then repeat it word for word.",
          audioScript:
            "Creative breakthroughs rarely emerge from isolation alone; they flourish when distinct perspectives collide in an atmosphere of trust.",
          referenceText:
            "Creative breakthroughs rarely emerge from isolation alone; they flourish when distinct perspectives collide in an atmosphere of trust.",
          hideTextDuringAudio: true,
          maxReplays: 1,
          prepSeconds: 0,
          recordSeconds: 18,
        },
      },
      {
        partKey: "quick_fire",
        partOrder: 2,
        itemIndex: 0,
        targetCefr: "B1",
        inQuickMode: false,
        payload: {
          audioKey: "qf_0",
          title: "Question 1 of 3 · Everyday",
          instruction: "Listen to the question, take 5 seconds to think, and answer naturally.",
          promptText:
            "Do you prefer talking with friends through voice calls or text messages, and what makes one feel easier?",
          audioScript:
            "Do you prefer talking with friends through voice calls or text messages, and what makes one feel easier?",
          hideTextDuringAudio: false,
          maxReplays: 1,
          prepSeconds: 5,
          recordSeconds: 30,
        },
      },
      {
        partKey: "quick_fire",
        partOrder: 2,
        itemIndex: 1,
        targetCefr: "B2",
        inQuickMode: false,
        payload: {
          audioKey: "qf_1",
          title: "Question 2 of 3 · Compare & Explain",
          instruction: "Listen to the question, take 5 seconds to think, and explain your view.",
          promptText:
            "What separates constructive feedback that helps someone improve from criticism that simply discourages them?",
          audioScript:
            "What separates constructive feedback that helps someone improve from criticism that simply discourages them?",
          hideTextDuringAudio: false,
          maxReplays: 1,
          prepSeconds: 5,
          recordSeconds: 35,
        },
      },
      {
        partKey: "quick_fire",
        partOrder: 2,
        itemIndex: 2,
        targetCefr: "C1",
        inQuickMode: false,
        payload: {
          audioKey: "qf_2",
          title: "Question 3 of 3 · Abstract",
          instruction: "Listen to the question, take 5 seconds to think, and give a nuanced answer.",
          promptText:
            "Should schools dedicate as much time to teaching spoken communication and persuasion as they do to written essays?",
          audioScript:
            "Should schools dedicate as much time to teaching spoken communication and persuasion as they do to written essays?",
          hideTextDuringAudio: false,
          maxReplays: 1,
          prepSeconds: 5,
          recordSeconds: 35,
        },
      },
      {
        partKey: "long_turn",
        partOrder: 3,
        itemIndex: 0,
        targetCefr: "B2",
        inQuickMode: true,
        payload: {
          title: "Structured Long Turn",
          instruction:
            "You have 30 seconds to organize your thoughts, then speak continuously for 90 seconds covering all 3 bullet points.",
          promptText:
            "Describe a memorable teacher, mentor, or teammate who influenced how you think or communicate.",
          bulletPoints: [
            "Introduce who this person was and the context in which you met them.",
            "Explain one specific habit or piece of advice from them that stood out to you.",
            "Discuss how their influence still shows up in your work, studies, or relationships today.",
          ],
          prepSeconds: 30,
          recordSeconds: 90,
        },
      },
      {
        partKey: "listen_summarize",
        partOrder: 4,
        itemIndex: 0,
        targetCefr: "B2",
        inQuickMode: false,
        payload: {
          audioKey: "ls_0",
          title: "Listen & Summarize · Mini-Talk",
          instruction:
            "Listen carefully to the 40-second talk (the script is hidden). Then summarize the main points in your own words and share a brief takeaway.",
          promptText:
            "Summarize the speaker's main points about why storytelling makes technical ideas easier to remember, and add one brief takeaway of your own.",
          audioScript:
            "Whenever experts present complex data, they often lead with spreadsheets and abstract definitions, yet audiences usually forget most raw numbers within an hour. Memory researchers find that weaving facts into a brief story dramatically boosts recall. When we hear about a real person facing a concrete obstacle, our brains connect the statistics to cause, emotion, and resolution. That does not mean replacing evidence with drama; rather, framing accurate numbers inside a clear human narrative helps listeners both grasp the problem and remember the solution days later.",
          expectedIdeas: [
            "Audiences quickly forget raw statistics and abstract definitions.",
            "Framing facts inside a story significantly improves memory and recall.",
            "Concrete human obstacles connect data to cause, emotion, and resolution.",
            "Stories should complement accurate evidence rather than replace it.",
          ],
          hideTextDuringAudio: true,
          maxReplays: 1,
          prepSeconds: 15,
          recordSeconds: 55,
        },
      },
    ],
  },
] as const;

export function getLevelTestFormById(formId: string): CuratedLevelTestForm | undefined {
  return CURATED_LEVEL_TEST_FORMS.find((f) => f.id === formId);
}

/**
 * Selects the least-recently-used curated form so retakes always offer fresh prompts.
 */
export function selectNextLevelTestForm(recentFormIds: readonly string[]): CuratedLevelTestForm {
  const used = new Set(recentFormIds);
  const unseen = CURATED_LEVEL_TEST_FORMS.find((f) => !used.has(f.id));
  if (unseen) return unseen;

  // All 4 seen: pick the one used longest ago (or rotate past the most recent one)
  const mostRecent = recentFormIds[0];
  const rotated = CURATED_LEVEL_TEST_FORMS.find((f) => f.id !== mostRecent);
  return rotated ?? CURATED_LEVEL_TEST_FORMS[0]!;
}

/**
 * Returns the ordered item specs for a form + test mode (`full` = 5 parts / 10 items, `quick` = 3 parts / 6 items).
 */
export function buildItemsForFormAndMode(
  form: CuratedLevelTestForm,
  mode: LevelTestMode,
): CuratedTestItemSpec[] {
  if (mode === "quick") {
    return form.items.filter((item) => item.inQuickMode);
  }
  return [...form.items];
}

/**
 * Looks up the audio script for a cached TTS prompt audio request (`GET /api/level-test/prompt-audio`).
 */
export function findPromptAudioSpec(
  formId: string,
  audioKey: string,
): { script: string; partKey: LevelTestPartKey } | null {
  const form = getLevelTestFormById(formId);
  if (!form) return null;
  const item = form.items.find((i) => i.payload.audioKey === audioKey);
  if (!item?.payload.audioScript) return null;
  return {
    script: item.payload.audioScript,
    partKey: item.partKey,
  };
}
