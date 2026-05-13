/** Utility type: make specific keys optional */
export type PartialBy<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;

/** Utility type: make specific keys required */
export type RequiredBy<T, K extends keyof T> = Omit<T, K> & Required<Pick<T, K>>;

/** Utility type: extract string keys */
export type StringKeys<T> = Extract<keyof T, string>;

/** Branded type for nominal typing */
export type Brand<T, B extends string> = T & { __brand: B };

/** UUID branded type */
export type UUID = Brand<string, 'UUID'>;

/** ISO date string branded type */
export type ISODateString = Brand<string, 'ISODate'>;

/** Currency amount in cents */
export type CentsAmount = Brand<number, 'Cents'>;
