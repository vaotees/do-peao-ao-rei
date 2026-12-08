/** A stable string per object (a React key or a restart key for "a new message"). */
const ids = new WeakMap<object, number>()
let next = 0

export function objectKey(value: object | null | undefined): string {
  if (!value) return 'none'
  let id = ids.get(value)
  if (id === undefined) {
    next += 1
    id = next
    ids.set(value, id)
  }
  return `k${id}`
}
