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

export const useCanvasEvents = ({
  save,
  canvas,
  setSelectedObjects,
  clearSelectionCallback,
}: UseCanvasEventsProps) => {
  const audioStatesRef = useRef<Map<string, AudioState>>(new Map());

  useEffect(() => {
    if (!canvas) {
      return;
    }

    const audioStates = audioStatesRef.current;

    const getAudioGroup = (object?: fabric.Object | null) => {
      if (!object) return null;

      const name = (object as any).name;
      const dataType = (object as any).data?.type;

      if (name === "audio" || dataType === "audio-player") {
        return object as fabric.Group;
      }

      if (object.group) {
        const groupName = (object.group as any).name;
        const groupType = (object.group as any).data?.type;
        if (groupName === "audio" || groupType === "audio-player") {
          return object.group as fabric.Group;
        }
      }

      return null;
    };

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

    const pauseOthers = (currentId: string) => {
      audioStates.forEach((state, id) => {
        if (id !== currentId) {
          state.audio.pause();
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

      pauseOthers(id);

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
      if (!group) return;
      const id = getAudioId(group);
      disposeState(id);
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

    const resolveAudioGroupFromEvent = (event: fabric.IEvent<MouseEvent>) => {
      const primary =
        (event.subTargets && event.subTargets[0]) ? event.subTargets[0] : event.target;
      return getAudioGroup(primary as fabric.Object | undefined);
    };

    const handleMouseUp = (event: fabric.IEvent<MouseEvent>) => {
      const group = resolveAudioGroupFromEvent(event);
      if (!group) return;
      toggleAudio(group);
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
      const group = getAudioGroup(object);
      if (group) {
        ensureState(group);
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
    };
  }, [
    canvas,
    clearSelectionCallback,
    save,
    setSelectedObjects, // No need for this, this is from setState
  ]);
};
