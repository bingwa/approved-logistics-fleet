// A letter, nine digits and a letter. A person's PIN starts with A, a company's with P.
export const isKraPin = (value: string) => /^[A-Z]\d{9}[A-Z]$/.test(value)
export const isPersonalKraPin = (value: string) => /^A\d{9}[A-Z]$/.test(value)
export const PERSONAL_PIN_HELP = "Enter the driver's own KRA PIN: A, nine digits and a letter, such as A012345678Z"
