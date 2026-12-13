export class GuideError extends Error {
  constructor(public status: number, code: string) { super(code); }
}
