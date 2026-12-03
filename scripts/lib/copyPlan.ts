/**
 * Flat copy planning for copy-media. public/media is one folder, so two source
 * files with the same basename would silently overwrite each other: fail loudly.
 */
export function planFlatCopy(sourcePaths: readonly string[]): Map<string, string> {
  const plan = new Map<string, string>()
  for (const src of sourcePaths) {
    const name = src.split(/[\\/]/).pop() ?? src
    const prev = plan.get(name)
    if (prev !== undefined) {
      throw new Error(`basename collision in public/media: "${name}" from "${prev}" and "${src}"`)
    }
    plan.set(name, src)
  }
  return plan
}
