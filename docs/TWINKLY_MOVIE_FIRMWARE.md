# Twinkly movie support by firmware

Source review on 2026-12-30. Firmware milestones come from the community-maintained XLED reference. Twinkly's help center describes official app and controller behavior. The configured controllers did not respond to read-only checks from the development session, so the milestones below have yet to be verified on those devices.

## Documented milestones

| Firmware | Feature                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1.99.18  | The local API exposes the firmware version through `GET /xled/v1/fw/version`. The legacy movie upload uses `POST /xled/v1/led/movie/full` and `POST /xled/v1/led/movie/config` for raw frames and playback settings. [Firmware version](https://xled-docs.readthedocs.io/en/latest/rest_api.html#get-firmware-version), [movie upload](https://xled-docs.readthedocs.io/en/latest/rest_api.html#upload-full-movie), [movie configuration](https://xled-docs.readthedocs.io/en/latest/rest_api.html#set-led-movie-config) |
| 2.4.14   | XLED documents the fragmented realtime UDP format for Generation II starting here. Realtime streaming and stored movies use separate paths. [Realtime protocol](https://xled-docs.readthedocs.io/en/latest/protocol_details.html#version-3)                                                                                                                                                                                                                                                                              |
| 2.5.6    | The multi-movie API lists movies and frame capacity, creates a movie record with metadata, uploads raw frames to that record, and selects movies for playback. The playlist API stores an ordered list of movie UUIDs and durations in seconds. [Movies](https://xled-docs.readthedocs.io/en/latest/rest_api.html#get-list-of-movies), [current movie](https://xled-docs.readthedocs.io/en/latest/rest_api.html#get-current-movie), [playlists](https://xled-docs.readthedocs.io/en/latest/rest_api.html#get-playlist)   |

## Controller behavior

- Twinkly documents on-device playlists for Generation II retail devices. The official limits are up to 15 stored effects and one playlist of up to 15 entries. The actual count depends on effect size. Twinkly also says a Generation II playlist survives a power interruption. [Generation comparison](https://help.twinkly.com/hc/en-gb/articles/18277821478173-what-are-the-differences-between-generation-i-and-generation-ii) · [Playlist limits](https://help.twinkly.com/hc/en-gb/articles/18277795063069-how-do-i-create-my-effects-playlist) · [Power interruption](https://help.twinkly.com/hc/en-gb/articles/18277762892189-what-happens-if-i-unplug-my-twinkly-device-from-the-power-source)
- Twinkly lists playlist support for specific Plus and PRO models in its Scenes documentation. Verify the local API per model before applying retail limits to these controllers. [Controller compatibility](https://help.twinkly.com/hc/en-gb/articles/31045049635485-What-is-the-Scene-Feature-and-How-to-Use-It)
- `GET /xled/v1/movies` reports `available_frames` and `max_capacity`. Its sample response omits `max`. Sparkly displays `max` when present. Its meaning and relationship to the `gestalt.max_movies` field should be checked on hardware before using either to enforce a limit. XLED documents `DELETE /movies` as clearing all stored movies and the playlist. [Movie listing and deletion](https://xled-docs.readthedocs.io/en/latest/rest_api.html#get-list-of-movies)

## Sparkly findings and open questions

Sparkly's [Send Movie implementation](../packages/backend/src/deviceClient/DevicePlayback.ts) uses the legacy single-slot upload for firmware older than 2.5.6 and firmware family D. On newer firmware it checks the library's free frame capacity before rendering and again before uploading. Recordings of unknown length stop if the next frame would exceed the available space. Successful uploads append the movie and select it for playback. An interrupted upload can leave a new entry visible in the device library.

The Send Movie dialog estimates storage immediately as its movie-only frame rate or length changes. It shows the free frame capacity as a playback duration at the selected FPS and can fill in the longest fitting length. Continuous effects use a playback duration in seconds, fixed loops use a cycle count, and effects that finish their own cycle have an unknown frame count until rendering. These choices are independent of live playback and the sequence length and cycle count used by Movie length rotation.

Both hardware upload paths render the frames into a temporary file before sending them. Sparkly removes the temporary file when the operation finishes. The device mode follows the selected movie after a successful upload. If the documented selection path `/led/movies/current` reports HTTP 404, Sparkly tries [the Python XLED client's path](https://xled.readthedocs.io/en/stable/_modules/xled/control.html#ControlInterface.set_movies_current), `/movies/current`. The effect of a legacy upload on an existing Generation II library, current selection, and playlist still needs a hardware check.

The [file upload transport](../packages/backend/src/deviceClient/MovieFileUpload.ts) supplies a known content length on both runtimes. Node streams the file and reports progress per chunk. The packaged Bun runtime sends a file body and reports the byte count after the controller responds. The file transfer uses a socket inactivity timeout and can be cancelled by the caller. Movie metadata and playback commands have separate 15-second request deadlines.

Device Debug reads firmware and stored movies from a connected Twinkly controller. The table shows the controller's movie IDs, UUIDs, names, descriptor types, LED counts, frame counts, and FPS. When FPS is positive, it shows one loop's duration as minutes, seconds, and remaining frames (`mm:ss,ff`). An empty library and a missing endpoint are reported separately. Read success establishes support for listing on that controller. Playback and writes need their own checks.

Device Debug also reads the stored playlist through `GET /xled/v1/playlist`. It shows movie UUIDs and play times in seconds in controller order, with names from the movie library when available.

## Deleting stored movies

Observed on 2026-12-31 on one controller (product `TWF020STP9`, 20 LEDs, firmware family F, version 2.9.1). Other firmware may differ.

| Request                                                         | Result                                                                  |
| --------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `DELETE /xled/v1/movies/{id}`, newest movie (undocumented)      | `1000`, also in playlist mode. The movie leaves the playlist too.       |
| Same, an older movie                                            | HTTP 412, code `1104`                                                   |
| Same, the movie playing in `movie` mode                         | HTTP 412, code `1102`. With output off the selection moves to movie 0.  |
| Same, unknown ID                                                | HTTP 412, code `1103`                                                   |
| `DELETE /xled/v1/movies` in `movie` mode                        | HTTP 200 with code `1102`; nothing is deleted                           |
| `DELETE /xled/v1/movies` with output off or in `rt` mode        | All movies are removed                                                  |
| `GET /xled/v1/movies/current` with nothing selected             | HTTP 204 with a JSON content type and no body                           |
| `POST /xled/v1/led/movie/full` and `/led/movie/config` (legacy) | The whole library is replaced by one movie named after the selected one |

No request for reading stored frames back is documented, so a deleted movie has to be uploaded again from its source, such as Sparkly or the Twinkly app. Sparkly's **Saved effects** page deletes the newest movie or all of them, switching output off first when the controller would refuse, and then resumes playback if anything is left.

To establish behavior on hardware, record the model, firmware family, version, stored movies, and playlist before and after two Sparkly sends on a controller with effects already saved through the Twinkly app. Confirm that the last film plays and the pre-existing entries and playlist are still present.
