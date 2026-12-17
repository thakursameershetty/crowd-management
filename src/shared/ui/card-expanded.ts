import { createContext, useContext } from 'react';

/** True inside a card's expanded (focus) view: charts use it to draw larger. */
export const CardExpandedContext = createContext(false);
export const useCardExpanded = () => useContext(CardExpandedContext);
