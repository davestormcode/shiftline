import type { TrialBoard, TrialTask } from "./model";

const monday: [string, string, number, number][] = [
  ["Build the stage", "Plenary", 4, 2],
  ["Lay the stage carpet", "Plenary", 2, 1],
  ["Build the set", "Stage", 3, 2],
  ["Hang the Momentum arrows", "Scenic", 2, 1],
  ["Set up the digital displays", "Foyer", 2, 1],
  ["Set up the microphones", "Stage", 1, 0.5],
  ["Run signal cables to control", "Front of house", 2, 1],
  ["Position the lectern", "Stage", 2, 0.25],
  ["Fit the welcome graphics", "Registration", 2, 0.5],
  ["Clear the empty flight cases", "Loading bay", 2, 0.5],
];
const extraSites = ["Breakout A", "Breakout B", "Atrium", "Hospitality", "Green room"];
const extraJobs = ["Position the display", "Lay the cable run", "Fit the signage", "Set up the laptop", "Load the holding slide", "Test playback", "Check the power feed", "Label the cables", "Tidy the cases", "Walk the room with the PM"];
const tuesday: typeof monday = [
  ["Fit the presenter microphones", "Green room", 2, 0.5],
  ["Load the final speaker slides", "Front of house", 1, 0.5],
  ["Run the presenter soundcheck", "Stage", 2, 0.5],
  ["Switch the displays to the welcome loop", "Foyer", 1, 0.25],
  ["Walk the room before doors open", "Plenary", 2, 0.25],
];
export function exampleBoard(size: 10 | 30 | 60): TrialBoard {
  const jobs = [...monday, ...extraSites.flatMap(location => extraJobs.map((title): typeof monday[number] => [title, location, 1, 0.5]))];
  const makeTask = ([title, location, people, hours]: typeof monday[number], day: string): TrialTask => ({
    id: crypto.randomUUID(), day, title, location, people, hours, waiting: title === "Lay the stage carpet", done: false, completedBy: "",
  });
  return {
    name: "ELT build trial", activeDay: "monday",
    days: [{ id: "monday", label: "Monday evening" }, { id: "tuesday", label: "Tuesday morning" }],
    tasks: [...jobs.slice(0, size).map(row => makeTask(row, "monday")), ...tuesday.map(row => makeTask(row, "tuesday"))],
  };
}
