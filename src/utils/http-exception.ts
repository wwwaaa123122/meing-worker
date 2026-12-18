export class HTTPException extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'HTTPException'
    this.status = status
  }
}
