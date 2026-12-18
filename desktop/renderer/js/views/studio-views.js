/* The "Make" screens (Teacher assistant, Test Maker, Practice), registered with the shell in one place so
 * main.js only needs a two-line hook: titles for the top bar and a render() per view. */
import { initTests, renderTestsView } from "./tests.js";
import { initAssistant, renderAssistantView } from "./assistant.js";
import { initPractice, renderPracticeView } from "../practice/view.js";

export const STUDIO_VIEWS = {
  assistant: { title: "Teacher assistant", sub: "Tell it what you need — a test, worksheets, a practice, a worksheet on any grammar point.", render: () => renderAssistantView() },
  tests: { title: "Test Maker", sub: "Pick a unit or a grammar point (and any words of your own), choose the skills and parts, and get a printable test with its answer key.", render: () => renderTestsView() },
  practice: { title: "Practice", sub: "Games and exercises for any words: on your own, in turns, in teams or as a whole class — with levels, trophies and records.", render: () => renderPracticeView() },
};

export function initStudio() {
  initTests();
  initPractice();
  initAssistant();
}
