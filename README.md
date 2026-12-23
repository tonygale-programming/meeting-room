# Meeting Room Booking

A UI for booking one meeting room within a working day (09:00–18:00).

## Known limitations

- **Undoing an edit after a lost response.** An edit sends only the fields that changed since the form opened, so it can't overwrite someone else's change to the others. If the server saves an edit but the connection drops before its answer arrives, the form shows a network error and stays open. Setting a field back to its original value and saving again then sends nothing for that field, so the first edit stays saved. The list shows what is really stored. To undo the edit, close the form, open the booking again and change it there. The mock API runs in the browser, so this mainly matters with a real backend. The fix would be to keep sending every field already attempted after a failed save.
