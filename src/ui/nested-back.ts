import { useState } from "react";

type NestedBack = () => void;
type Entry = { id: number; key: object; handler: NestedBack };

const handlers: Entry[] = [];
let nextId = 1;

function nextNestedBackId() {
  return nextId++;
}

/** Assign an id on first render. Parents render first, so inner screens get a higher id. */
export function useNestedBackId() {
  const [id] = useState(nextNestedBackId);
  return id;
}

/** Register a nested screen dismiss handler. The logo uses the innermost one. */
export function registerNestedBack(handler: NestedBack, id: number, key: object) {
  handlers.push({ id, key, handler });
  handlers.sort((a, b) => a.id - b.id);
  return () => {
    const index = handlers.findIndex(item => item.key === key);
    if (index >= 0) handlers.splice(index, 1);
  };
}

export function dismissNestedBack() {
  const entry = handlers[handlers.length - 1];
  if (!entry) return false;
  entry.handler();
  return true;
}
