export const entries = () => [{ id: '1' }, { id: '2' }]
export const load = ({ params }: { params: { id: string } }) => ({ id: params.id })
