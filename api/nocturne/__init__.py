"""Nocturne: an evening programme you can book from.

The package is split by business capability rather than by technical layer:

* ``accounts``      people, passwords and access tokens
* ``catalogue``     events and the search over them
* ``reservations``  bookings, seat holds and cancellations

Cross-cutting pieces (configuration, persistence, HTTP problem responses)
live at the top level.
"""
