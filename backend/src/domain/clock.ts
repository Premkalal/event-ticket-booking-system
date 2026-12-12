/**
 * Abstraction over wall-clock time so domain logic can be tested deterministically in UTC.
 */
export interface Clock {
  now(): Date;
}

export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
}

export class FixedClock implements Clock {
  private current: Date;

  constructor(initialDate: Date) {
    this.current = new Date(initialDate.getTime());
  }

  now(): Date {
    return new Date(this.current.getTime());
  }

  setNow(date: Date): void {
    this.current = new Date(date.getTime());
  }

  advanceByMs(ms: number): void {
    this.current = new Date(this.current.getTime() + ms);
  }
}
