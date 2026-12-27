/** Example questions. "expected" holds names that a full answer must contain. */
export const QUESTIONS = [
  {
    label: "4 hops",
    question: "Voltis Cloud is down. Which customers are affected?",
    expected: ["Oakline Books", "Fennick Garden", "Tidewater Coffee"],
  },
  {
    label: "3 hops",
    question: "Who leads the team that owns the service Tidewater Coffee uses?",
    expected: ["Amir Cohen"],
  },
  {
    label: "3 hops",
    question: "Which vendor hosts the database behind the Returns Service?",
    expected: ["Brightwave Hosting"],
  },
  {
    label: "0 hops",
    question: "How many days after delivery can a shopper ask for a refund?",
    expected: ["45"],
  },
];
