# Bugfix: 05-bugfix-ghost-it

## Summary

Found during a real-browser test of Couch Arena (headless Chrome, one virtual phone, three AI racers). The human player was IT when their phone dropped ("Test signal drop"). Their car turned into a ghost but stayed IT, so the round stalled: a ghost gets no input, so nobody could be chased, and the live cars kept crashing into a car that is supposed to be in the spirit realm.

## Current Behavior (Defect)

1. WHEN the IT racer's phone disconnects during the countdown or a race THEN the system keeps the ghosted car as IT, and the round has no driver able to tag anyone.
2. WHEN a live car touches a ghosted IT car THEN the system passes IT from the ghost to the live car, as if the absent player had tagged it.
3. WHEN a live car drives into a ghost car THEN the system bounces both cars apart and emits crash events, so a disconnected player's car still blocks the track.

## Expected Behavior (Correct)

1. WHEN the IT racer is ghosted during the countdown or a race THEN the system SHALL pass IT to a randomly chosen racer who is not a ghost, and toast who is IT now.
2. WHEN any car overlaps a ghost car THEN the system SHALL NOT tag, push apart or bounce either car, and SHALL NOT emit a crash event for that pair.

## Unchanged Behavior (Regression Prevention)

1. WHEN two live cars overlap THEN the system SHALL CONTINUE TO push them apart, bounce them and pass IT on contact (with the 1.2 s tag-back immunity).
2. WHEN a ghost car hits a wall THEN the system SHALL CONTINUE TO keep it inside the arena.
3. WHEN a ghosted racer rejoins within the grace window THEN the system SHALL CONTINUE TO give back their car and score (they do not get IT back).
4. WHEN a non-IT racer is ghosted THEN the system SHALL CONTINUE TO leave IT where it is.
