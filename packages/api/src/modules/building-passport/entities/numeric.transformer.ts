export const numericTransformer = {
  to: (value: number) => value,
  from: (value: string | number): number => Number(value)
}

