// Event-day checklist (client prototype "Checklists", Dec 23). Keys are the task text, so
// renaming a task starts it fresh; ticks store who and when.
export const EVENT_TASKS: [group: string, tasks: string[]][] = [
  [
    "Before departure",
    [
      "Load matched equipment and games",
      "Inspect trailer, hitch, tires and lights",
      "Check weather, route and venue restrictions",
      "Verify assigned crew and required safety equipment",
    ],
  ],
  [
    "Arrival & setup",
    [
      "Record actual arrival",
      "Check surface, clearances and safe parking",
      "Complete power and activity safety checks",
      "Confirm balance status before gameplay",
    ],
  ],
  [
    "During event",
    [
      "Apply player capacity and rotations",
      "Monitor activities and supervision",
      "Record incidents or material changes",
    ],
  ],
  [
    "Pack-down & return",
    [
      "Inspect and count returned equipment",
      "Record damage and maintenance needs",
      "Close the job and reconcile any approved payment",
    ],
  ],
];
export const TASK_NAMES = EVENT_TASKS.flatMap(([, t]) => t);
export type TaskTicks = Record<string, { by: string; at: string }>;
