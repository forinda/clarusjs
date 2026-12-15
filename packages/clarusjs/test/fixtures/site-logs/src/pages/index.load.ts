export async function load() {
  console.log('loader-ran')
  console.warn('loader-warned')
  return { name: 'logs' }
}
