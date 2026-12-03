/** UPDATE/DELETE com RLS costuma voltar 0 linhas, sem erro do PostgREST. */

export function writeMissError(input: {
  rowVisible: boolean;
  notFound: string;
  denied: string;
}): string {
  return input.rowVisible ? input.denied : input.notFound;
}
