import { fabric } from "fabric";
import { useEffect, useRef } from "react";

interface UseCanvasEventsProps {
  save: () => void;
  canvas: fabric.Canvas | null;
  setSelectedObjects: (objects: fabric.Object[]) => void;
  clearSelectionCallback?: () => void;
}

interface AudioState {
  audio: HTMLAudioElement;
  group: fabric.Group;
  onTimeUpdate: () => void;
  onEnded: () => void;
  onPlay: () => void;
  onPause: () => void;
}

interface VideoState {
  video: HTMLVideoElement;
  container: HTMLDivElement;
  group: fabric.Group;
}

export const useCanvasEvents = ({
  save,
  canvas,
  setSelectedObjects,
  clearSelectionCallback,
}: UseCanvasEventsProps) => {
  const audioStatesRef = useRef<Map<string, AudioState>>(new Map());
  const videoStatesRef = useRef<Map<string, VideoState>>(new Map());

  useEffect(() => {
    if (!canvas) {
      return;
    }

    const audioStates = audioStatesRef.current;

    const isAudioGroup = (object: fabric.Object) => {
      const name = (object as any).name;
      const dataType = (object as any).data?.type;
      return name === "audio" || dataType === "audio-player";
    };

    const isVideoGroup = (object: fabric.Object) => {
      const name = (object as any).name;
      const dataType = (object as any).data?.type;
      return name === "video" || dataType === "video-player";
    };

    const getGroupBy = (
      object: fabric.Object | null | undefined,
      predicate: (object: fabric.Object) => boolean,
    ) => {
      if (!object) return null;

      if (predicate(object)) {
        return object as fabric.Group;
      }

      if (object.group) {
        if (predicate(object.group)) {
          return object.group as fabric.Group;
        }
      }

      return null;
    };

    const getAudioGroup = (object?: fabric.Object | null) =>
      getGroupBy(object, isAudioGroup);

    const getVideoGroup = (object?: fabric.Object | null) =>
      getGroupBy(object, isVideoGroup);

    const getAudioId = (group: fabric.Group) => {
      const id =
        (group as any).audioId ||
        (group as any).data?.audioId ||
        (group as any).audioUrl ||
        `audio-${Date.now()}-${Math.random()}`;

      (group as any).audioId = id;
      group.set("data", {
        ...(group.get("data") || {}),
        type: "audio-player",
        audioId: id,
      });

      return id;
    };

    const getChildByName = <T extends fabric.Object>(
      group: fabric.Group,
      name: string,
    ): T | undefined => {
      return group.getObjects().find((object) => (object as any).name === name) as T | undefined;
    };

    const formatTime = (value: number) => {
      if (!Number.isFinite(value) || value < 0) {
        return "00:00";
      }
      const seconds = Math.floor(value);
      const minutes = Math.floor(seconds / 60)
        .toString()
        .padStart(2, "0");
      const remainder = (seconds % 60).toString().padStart(2, "0");
      return `${minutes}:${remainder}`;
    };

    const updateStatusLabel = (group: fabric.Group, current: number) => {
      const label = getChildByName<fabric.Text>(group, "audio-status");
      if (!label) return;
      label.set({ text: formatTime(current) });
    };

    const setPlayingVisual = (group: fabric.Group, isPlaying: boolean) => {
      const playIcon = getChildByName<fabric.Triangle>(group, "audio-play-icon");
      const pauseLeft = getChildByName<fabric.Rect>(group, "audio-pause-left");
      const pauseRight = getChildByName<fabric.Rect>(group, "audio-pause-right");

      playIcon?.set({ visible: !isPlaying });
      pauseLeft?.set({ visible: isPlaying });
      pauseRight?.set({ visible: isPlaying });
      group.canvas?.requestRenderAll();
    };

    const disposeState = (id: string) => {
      const state = audioStates.get(id);
      if (!state) return;

      state.audio.pause();
      state.audio.removeEventListener("timeupdate", state.onTimeUpdate);
      state.audio.removeEventListener("ended", state.onEnded);
      state.audio.removeEventListener("play", state.onPlay);
      state.audio.removeEventListener("pause", state.onPause);
      audioStates.delete(id);
    };

    const ensureState = (group: fabric.Group) => {
      const url = (group as any).audioUrl as string | undefined;
      if (!url) return null;

      const id = getAudioId(group);
      let existing = audioStates.get(id);

      if (!existing) {
        const audio = new Audio(url);
        audio.preload = "auto";

        const handleTimeUpdate = () => {
          updateStatusLabel(group, audio.currentTime);
          group.canvas?.requestRenderAll();
        };

        const handleEnded = () => {
          setPlayingVisual(group, false);
          updateStatusLabel(group, 0);
        };

        const handlePlay = () => {
          setPlayingVisual(group, true);
        };

        const handlePause = () => {
          setPlayingVisual(group, false);
        };

        audio.addEventListener("timeupdate", handleTimeUpdate);
        audio.addEventListener("ended", handleEnded);
        audio.addEventListener("play", handlePlay);
        audio.addEventListener("pause", handlePause);

        existing = {
          audio,
          group,
          onTimeUpdate: handleTimeUpdate,
          onEnded: handleEnded,
          onPlay: handlePlay,
          onPause: handlePause,
        };

        audioStates.set(id, existing);

        // Initialize label once metadata is loaded.
        if (audio.readyState >= 1) {
          updateStatusLabel(group, audio.currentTime);
        } else {
          audio.addEventListener(
            "loadedmetadata",
            () => {
              updateStatusLabel(group, audio.currentTime);
              group.canvas?.requestRenderAll();
            },
            { once: true },
          );
        }
      }

      existing.group = group;
      return existing;
    };

    const getVideoId = (group: fabric.Group) => {
      const explicit =
        (group as any).videoId ||
        (group as any).data?.videoId ||
        (group as any).videoUrl ||
        `video-${Date.now()}-${Math.random()}`;

      (group as any).videoId = explicit;
      group.set("data", {
        ...(group.get("data") || {}),
        type: "video-player",
        videoId: explicit,
      });

      return explicit;
    };

    const ensureVideoState = (group: fabric.Group) => {
      const id = getVideoId(group);
      const url = (group as any).videoUrl as string | undefined;
      if (!url) return null;

      let state = videoStatesRef.current.get(id);
      if (state) {
        state.group = group;
        return state;
      }

      const container = document.createElement("div");
      container.style.position = "absolute";
      container.style.pointerEvents = "auto";
      container.style.userSelect = "none";
      container.style.zIndex = "20";
      container.style.transformOrigin = "top left";

      const video = document.createElement("video");
      video.src = url;
      video.controls = true;
      video.style.width = "100%";
      video.style.height = "100%";
      video.style.borderRadius = "14px";
      video.style.backgroundColor = "#000";

      container.appendChild(video);
      canvas.wrapperEl?.appendChild(container);

      const updatePosition = () => {
        group.setCoords();
        const coords = group.aCoords;
        if (!coords) return;

        const width = Math.hypot(coords.tr.x - coords.tl.x, coords.tr.y - coords.tl.y);
        const height = Math.hypot(coords.bl.x - coords.tl.x, coords.bl.y - coords.tl.y);

        container.style.width = `${width}px`;
        container.style.height = `${height}px`;
        container.style.left = `${coords.tl.x}px`;
        container.style.top = `${coords.tl.y}px`;
        container.style.transform = `rotate(${group.angle || 0}deg)`;
      };

      updatePosition();

      group.on("moving", updatePosition);
      group.on("scaling", updatePosition);
      group.on("rotating", updatePosition);

      const onDispose = () => {
        video.pause();
        container.remove();
        group.off("moving", updatePosition);
        group.off("scaling", updatePosition);
        group.off("rotating", updatePosition);
        videoStatesRef.current.delete(id);
      };

      state = { video, container, group, dispose: onDispose };
      videoStatesRef.current.set(id, state);

      video.addEventListener("click", (event) => {
        event.stopPropagation();
        canvas.setActiveObject(group);
        canvas.requestRenderAll();
      });

      video.addEventListener("loadedmetadata", updatePosition, { once: true });

      (group as any)._videoDispose = onDispose;

      return state;
    };

    const pauseAudiosExcept = (currentId: string) => {
      audioStates.forEach((state, id) => {
        if (id !== currentId) {
          state.audio.pause();
        }
      });
    };

    const pauseAllVideosExcept = (currentId: string) => {
      videoStatesRef.current.forEach((state, id) => {
        if (id !== currentId) {
          state.video.pause();
        }
      });
    };

    const toggleAudio = (group: fabric.Group) => {
      const state = ensureState(group);
      if (!state) return;

      const id = getAudioId(group);
      const { audio } = state;

      if (!audio.paused) {
        audio.pause();
        return;
      }

      pauseAudiosExcept(id);
      pauseAllVideosExcept("");

      void audio
        .play()
        .then(() => {
          // handled by 'play' event.
        })
        .catch(() => {
          // Autoplay rejection – ignore.
        });
    };

    const handleObjectAdded = () => {
      save();
    };

    const handleObjectRemoved = (event: fabric.IEvent<Event>) => {
      save();
      const group = getAudioGroup(event.target as fabric.Object | undefined);
      if (group) {
        const id = getAudioId(group);
        disposeState(id);
      }

      const videoGroup = getVideoGroup(event.target as fabric.Object | undefined);
      if (videoGroup) {
        const videoId = getVideoId(videoGroup);
        const state = videoStatesRef.current.get(videoId);
        if (state) {
          state.dispose();
        }
      }
    };

    const handleObjectModified = () => save();

    const handleSelectionCreated = (event: fabric.IEvent<Event>) => {
      setSelectedObjects(event.selected || []);
    };

    const handleSelectionUpdated = (event: fabric.IEvent<Event>) => {
      setSelectedObjects(event.selected || []);
    };

    const handleSelectionCleared = () => {
        setSelectedObjects([]);
        clearSelectionCallback?.();
    };

    const resolvePrimaryObject = (event: fabric.IEvent<MouseEvent>) => {
      const primary =
        (event.subTargets && event.subTargets[0]) ? event.subTargets[0] : event.target;
      return primary as fabric.Object | undefined;
    };

    const handleMouseUp = (event: fabric.IEvent<MouseEvent>) => {
      const primary = resolvePrimaryObject(event);
      if (!primary) return;

      const audioGroup = getAudioGroup(primary);
      if (audioGroup) {
        toggleAudio(audioGroup);
        return;
      }

      const videoGroup = getVideoGroup(primary);
      if (videoGroup) {
        const state = ensureVideoState(videoGroup);
        if (!state) return;

        const id = getVideoId(videoGroup);
        const isPlaying = !state.video.paused;

        if (isPlaying) {
          state.video.pause();
        } else {
          pauseAudiosExcept("");
          pauseAllVideosExcept(id);
          void state.video.play().catch(() => {
            // Autoplay may be blocked; user can press play manually.
          });
        }
      }
    };

    canvas.on("object:added", handleObjectAdded);
    canvas.on("object:removed", handleObjectRemoved);
    canvas.on("object:modified", handleObjectModified);
    canvas.on("selection:created", handleSelectionCreated);
    canvas.on("selection:updated", handleSelectionUpdated);
    canvas.on("selection:cleared", handleSelectionCleared);
    canvas.on("mouse:up", handleMouseUp);

    // Ensure persisted audio blocks work after loading saved state.
    canvas.getObjects().forEach((object) => {
      const audioGroup = getAudioGroup(object);
      if (audioGroup) {
        ensureState(audioGroup);
      }

      const videoGroup = getVideoGroup(object);
      if (videoGroup) {
        ensureVideoState(videoGroup);
      }
    });

    return () => {
      canvas.off("object:added", handleObjectAdded);
      canvas.off("object:removed", handleObjectRemoved);
      canvas.off("object:modified", handleObjectModified);
      canvas.off("selection:created", handleSelectionCreated);
      canvas.off("selection:updated", handleSelectionUpdated);
      canvas.off("selection:cleared", handleSelectionCleared);
      canvas.off("mouse:up", handleMouseUp);

      audioStates.forEach((_, id) => disposeState(id));
      videoStatesRef.current.forEach((state) => state.dispose());
      videoStatesRef.current.clear();
    };
  }, [
    canvas,
    clearSelectionCallback,
    save,
    setSelectedObjects, // No need for this, this is from setState
  ]);
};

