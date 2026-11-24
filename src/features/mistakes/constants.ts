import type { MistakeExampleItem, MistakeType } from "@/types/domain";

export interface MistakeTypeMeta {
  type: MistakeType;
  label: string;
  shortLabel: string;
  token: string;
  description: string;
}

export const MISTAKE_TYPE_LIST: readonly MistakeType[] = [
  "grammar",
  "pronunciation",
  "filler",
  "pause",
  "structure",
  "vocabulary",
] as const;

export const MISTAKE_TYPE_META: Record<MistakeType, MistakeTypeMeta> = {
  grammar: {
    type: "grammar",
    label: "Grammar",
    shortLabel: "Grammar",
    token: "var(--m-grammar)",
    description: "Verb tense, subject–verb agreement, articles, prepositions, and syntax.",
  },
  pronunciation: {
    type: "pronunciation",
    label: "Pronunciation",
    shortLabel: "Pronunciation",
    token: "var(--m-pron)",
    description: "Tricky sounds, word stress, and articulation clarity.",
  },
  filler: {
    type: "filler",
    label: "Filler habit",
    shortLabel: "Fillers",
    token: "var(--m-fillers)",
    description: "Repeated hesitation words like 'um', 'like', or 'you know'.",
  },
  pause: {
    type: "pause",
    label: "Long pauses",
    shortLabel: "Pauses",
    token: "var(--m-pauses)",
    description: "Extended mid-sentence silences that interrupt speaking flow.",
  },
  structure: {
    type: "structure",
    label: "Sentence structure",
    shortLabel: "Structure",
    token: "var(--m-structure)",
    description: "Run-on sentences, fragments, and variety in clause structure.",
  },
  vocabulary: {
    type: "vocabulary",
    label: "Vocabulary",
    shortLabel: "Vocab",
    token: "var(--m-lexical)",
    description: "Word choice, collocations, and precise phrasing.",
  },
};

export interface StarterMistakePreset {
  type: MistakeType;
  key: string;
  title: string;
  explanation: string;
  examples: MistakeExampleItem[];
  sampleOriginal: string;
  sampleCorrection: string;
}

/**
 * Curated common speaking targets so learners can proactively start drilling
 * even before accumulating sessions, or quickly add a known habit.
 */
export const STARTER_MISTAKE_PRESETS: readonly StarterMistakePreset[] = [
  {
    type: "grammar",
    key: "grammar:subject_verb_agreement",
    title: "Subject–verb agreement",
    explanation:
      "Singular third-person subjects (he, she, it, my friend, everyone) take a singular verb ending in -s/-es in the present simple, while plural subjects take the base verb. Pay special attention when words come between the subject and the verb.",
    examples: [
      {
        sentence: "She works at a design studio near the river.",
        highlight: "She works",
        note: "Third-person singular 'she' requires '-s' on 'work'.",
      },
      {
        sentence: "Everyone in my team enjoys morning coffee chats.",
        highlight: "Everyone ... enjoys",
        note: "'Everyone' is grammatically singular, even when referring to a group.",
      },
      {
        sentence: "The list of daily tasks looks much shorter today.",
        highlight: "The list ... looks",
        note: "Match the verb to the head noun 'list', not 'tasks'.",
      },
    ],
    sampleOriginal: "My brother work in a hospital and he don't like night shifts.",
    sampleCorrection: "My brother works in a hospital and he doesn't like night shifts.",
  },
  {
    type: "grammar",
    key: "grammar:verb_tense",
    title: "Past tense consistency",
    explanation:
      "When telling a story about a finished past event, keep all main action verbs in the past tense instead of slipping back into the present simple mid-story.",
    examples: [
      {
        sentence: "Yesterday I missed my train, so I took a taxi to the office.",
        highlight: "missed ... took",
        note: "Both completed actions stay consistently in the past simple.",
      },
      {
        sentence: "We walked around the old town and found a tiny bakery.",
        highlight: "walked ... found",
        note: "Irregular past verbs like 'found' pair with regular '-ed' verbs.",
      },
      {
        sentence: "When she arrived at the cafe, everyone was already waiting.",
        highlight: "arrived ... was waiting",
        note: "Past simple for the event + past continuous for background action.",
      },
    ],
    sampleOriginal: "Last weekend I go to the beach and meet my old friends.",
    sampleCorrection: "Last weekend I went to the beach and met my old friends.",
  },
  {
    type: "grammar",
    key: "grammar:articles",
    title: "Articles (a / an / the)",
    explanation:
      "Use 'a/an' when introducing a singular countable noun for the first time, 'the' when both speaker and listener know which specific one you mean, and no article for general plurals or uncountable concepts.",
    examples: [
      {
        sentence: "I bought a new notebook, and the notebook fits in my pocket.",
        highlight: "a new notebook ... the notebook",
        note: "First mention takes 'a'; second specific mention takes 'the'.",
      },
      {
        sentence: "Music helps me focus while I cook dinner.",
        highlight: "Music",
        note: "No article before uncountable nouns used in a general sense.",
      },
      {
        sentence: "She gave an honest answer during the interview.",
        highlight: "an honest ... the interview",
        note: "Use 'an' before vowel sounds ('honest' starts with a silent 'h').",
      },
    ],
    sampleOriginal: "I saw movie yesterday and movie was really exciting.",
    sampleCorrection: "I saw a movie yesterday and the movie was really exciting.",
  },
  {
    type: "pronunciation",
    key: "pronunciation:th_sound",
    title: "/θ/ and /ð/ ('th') pronunciation",
    explanation:
      "For English 'th' sounds (think, thank, this, brother), place the tip of your tongue lightly between your front teeth and let air flow smoothly instead of replacing it with /s/, /z/, /t/, or /d/.",
    examples: [
      {
        sentence: "I think Thursday is the best day for three quick meetings.",
        highlight: "think Thursday ... three",
        note: "Voiceless /θ/: push gentle air between tongue tip and top teeth.",
      },
      {
        sentence: "This weather feels much smoother than last month.",
        highlight: "This weather ... smoother",
        note: "Voiced /ð/: add vocal-cord vibration while keeping the tongue forward.",
      },
      {
        sentence: "Thank you for thinking through both of those options with me.",
        highlight: "Thank ... thinking through both",
        note: "Practice smooth transitions from /θ/ into 'r' and vowels.",
      },
    ],
    sampleOriginal: "I sink zis is ze third time.",
    sampleCorrection: "I think this is the third time.",
  },
  {
    type: "filler",
    key: "filler:like",
    title: "Overusing 'like'",
    explanation:
      "Using 'like' as a cushion between phrases slows down clarity and makes strong points sound uncertain. Replace unnecessary 'like' with a brief calm breath or a crisp connector such as 'for example' or 'about'.",
    examples: [
      {
        sentence: "The trip took about three hours and cost roughly forty dollars.",
        highlight: "about ... roughly",
        note: "Use precise approximations instead of 'like three hours'.",
      },
      {
        sentence: "I felt excited because the presentation went smoothly.",
        highlight: "felt excited",
        note: "Speak directly without inserting 'like' before adjectives.",
      },
      {
        sentence: "For example, practicing ten minutes a day builds real confidence.",
        highlight: "For example,",
        note: "Swap filler 'like' for intentional discourse markers.",
      },
    ],
    sampleOriginal: "It was like really crowded and like we waited like twenty minutes.",
    sampleCorrection: "It was really crowded, and we waited about twenty minutes.",
  },
  {
    type: "pause",
    key: "pause:long_hesitations",
    title: "Long hesitation pauses",
    explanation:
      "Long silences over 1 second happen when planning a whole sentence before speaking. Chunk ideas into short 4–7 word thought groups and use natural bridge phrases ('First of all', 'Another reason is') to keep momentum.",
    examples: [
      {
        sentence: "First of all, waking up early gives me quiet time to plan my day.",
        highlight: "First of all,",
        note: "Opening bridges buy thinking time naturally without dead air.",
      },
      {
        sentence: "What I mean is that small daily habits beat long weekend marathons.",
        highlight: "What I mean is",
        note: "Use conversational framing to smoothly transition into your point.",
      },
      {
        sentence: "On top of that, recording myself helps me notice patterns quickly.",
        highlight: "On top of that,",
        note: "Link ideas seamlessly so you keep a steady rhythm.",
      },
    ],
    sampleOriginal: "I enjoy travel because... [2.1s pause] ...it shows new places.",
    sampleCorrection: "I enjoy traveling because, above all, it introduces me to new cultures.",
  },
  {
    type: "structure",
    key: "structure:run_on_sentences",
    title: "Run-on sentences",
    explanation:
      "Chaining four or five clauses together with 'and... and... so...' makes spoken explanations hard to follow. Pause briefly at the end of a complete thought and start the next idea with a fresh subject or a clear connector ('however', 'because', 'which').",
    examples: [
      {
        sentence: "We arrived early. Because the museum was empty, we explored every room calmly.",
        highlight: "arrived early. Because",
        note: "Close one idea cleanly, then open the next with a subordinating connector.",
      },
      {
        sentence: "Remote work saves commuting time; however, it requires strong boundaries.",
        highlight: "time; however,",
        note: "Contrast ideas cleanly instead of stringing them with 'and'.",
      },
      {
        sentence: "I joined a running club that meets every Tuesday near the park.",
        highlight: "that meets",
        note: "Use relative clauses ('that', 'which', 'who') to pack detail neatly.",
      },
    ],
    sampleOriginal: "I woke up late and I missed the bus and so I called my manager and I arrived at ten.",
    sampleCorrection: "I woke up late and missed the bus. After calling my manager, I finally arrived at ten.",
  },
];
