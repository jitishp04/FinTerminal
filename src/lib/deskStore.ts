import { createLocalStore } from "./localStore";

export const { subscribe: subscribeDesks, getSnapshot: getSavedDesks, getServerSnapshot: getServerDesks, save: saveDesks } = createLocalStore("finterminal.desks.v1");

/** The four panels Desk used to be, which become the first desk. */
export const { subscribe: subscribePanels, getSnapshot: getSavedPanels } = createLocalStore("finterminal.layout.v1");
