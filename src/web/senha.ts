/** Vale só para esta aba: fechou, pede de novo. */
export const lerSenha = () => sessionStorage.getItem('gestao')
export const guardarSenha = (s: string) => sessionStorage.setItem('gestao', s)
