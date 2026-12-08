// The multistep demo whose steps are islands of their own (booking-form): the values and the engine live here, so
// every step's island works on the same form.
import { state } from 'clarusjs/runtime'
import { form } from 'clarusjs/forms'

export const booking = state({ attendee: { name: '', email: '' }, ticket: '' })
export const booked = state('')

export const bookingForm = form(booking, {
  async submit(values) {
    await new Promise((done) => setTimeout(done, 300)) // a request to your server
    booked.set(`Booked: 1 ${values.ticket} ticket for ${values.attendee.name}.`)
  },
})
