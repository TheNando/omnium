import { gtc } from "@omnium/appwrite";
import { useGames } from "@omnium/query";
import type { GameSearchResult } from "@omnium/schemas";
import type { RefObject } from "preact";
import { useEffect, useId, useRef, useState } from "preact/hooks";
import { coverColor, gameInitial } from "../../components/ListingCard";
import { cx, errorClass, fieldClass, hintClass, labelClass, LinkButton } from "../../components/ui";
import { useDebounced } from "../../lib/timeout";

const MIN_LETTERS = 2;

type Props = {
  game: GameSearchResult | null;
  onGame: (game: GameSearchResult | null) => void;
  /** They tried to list without a game. */
  missing: boolean;
  /** The search field, for moving focus here. */
  inputRef: RefObject<HTMLInputElement | null>;
};

/** Finds a game by name: a search field with a list of results, or the picked game. */
export function GamePicker({ game, onGame, missing, inputRef }: Props) {
  const id = useId();
  const [typed, setTyped] = useState("");
  const [closed, setClosed] = useState(false);
  const [active, setActive] = useState(0);
  const changeRef = useRef<HTMLButtonElement>(null);
  const activeRef = useRef<HTMLLIElement>(null);
  /** Picking and changing swap the field and the button, so focus has to follow. */
  const moveFocus = useRef(false);

  const q = typed.trim();
  const debounced = useDebounced(q, 220);
  const search = useGames(debounced);

  const longEnough = q.length >= MIN_LETTERS;
  // Results for what was typed before don't count.
  const current = longEnough && q === debounced;
  const failed = current && !search.data && search.isError && !search.isFetching;
  const results = current ? search.data : undefined;
  const searching = longEnough && !results && !failed;
  const noMatch = results?.length === 0;
  const open = !game && !closed && results !== undefined && results.length > 0;
  const activeIndex = open ? Math.min(active, results.length - 1) : -1;

  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    (game ? changeRef : inputRef).current?.focus();
  }, [game, inputRef]);

  useEffect(() => {
    if (activeIndex >= 0) activeRef.current?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  const choose = (next: GameSearchResult | null) => {
    moveFocus.current = true;
    setTyped("");
    setActive(0);
    setClosed(false);
    onGame(next);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    // Enter and the arrows belong to the keyboard's own suggestions while composing.
    if (event.isComposing) return;
    if (event.key === "Enter") {
      // Enter picks here. It never sends the form.
      event.preventDefault();
      if (open) choose(results[activeIndex]!);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!results?.length) return;
      event.preventDefault();
      if (!open) {
        setClosed(false);
        return;
      }
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((activeIndex + step + results.length) % results.length);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      setClosed(true);
    }
  };

  let hint = "Type at least 2 letters, then pick your game.";
  let announced = "";
  if (game) {
    announced = `${game.name} picked.`;
  } else if (searching) {
    hint = announced = "Searching…";
  } else if (failed) {
    hint = announced = "The search didn't load.";
  } else if (noMatch) {
    hint = announced = `No games match “${q}”. Check the spelling or try fewer words.`;
  } else if (open) {
    hint = "Pick your game.";
    announced =
      results.length === 1
        ? "1 game found. Press Enter to pick it."
        : `${results.length} games found. Use the up and down arrows, then Enter to pick one.`;
  } else if (results) {
    hint = "Press the down arrow to see the games again.";
  } else if (missing) {
    hint = "Pick your game from the list.";
  }
  const invalid = failed || missing;

  return (
    <>
      {/* Always here, so every change of state is read out. */}
      <p role="status" class="sr-only">
        {announced}
      </p>
      {game ? (
        <div class="mt-3 flex items-center gap-3.5 rounded-xl border-2 border-ink bg-paper px-3.5 py-3">
          <GameThumb game={game} class="size-11 text-[22px] sm:size-16 sm:text-3xl" />
          <div id={`${id}-picked`} class="min-w-0 flex-1">
            <p class="font-display m-0 text-xl leading-[1.2] font-extrabold break-words sm:text-[22px]">
              {game.name}
            </p>
            {game.year ? <p class="mt-0.5 mb-0 text-[15px] text-ink-muted">{game.year}</p> : null}
          </div>
          <LinkButton
            buttonRef={changeRef}
            aria-label="Change game"
            aria-describedby={`${id}-picked`}
            onClick={() => choose(null)}
          >
            Change
          </LinkButton>
        </div>
      ) : (
        <div class="mt-3">
          <label class={labelClass} for={`${id}-game`}>
            Game name
          </label>
          <input
            ref={inputRef}
            id={`${id}-game`}
            class={`${fieldClass} h-12 scroll-mt-32`}
            type="text"
            role="combobox"
            autocomplete="off"
            spellcheck={false}
            maxLength={200}
            placeholder="Try Temporum"
            value={typed}
            aria-autocomplete="list"
            aria-expanded={open}
            aria-controls={open ? `${id}-list` : undefined}
            aria-activedescendant={open ? `${id}-option-${activeIndex}` : undefined}
            aria-invalid={invalid}
            aria-describedby={`${id}-hint`}
            onInput={(event) => {
              setTyped(event.currentTarget.value);
              setActive(0);
              setClosed(false);
            }}
            onClick={() => setClosed(false)}
            onKeyDown={onKeyDown}
          />
          <p
            id={`${id}-hint`}
            class={cx(invalid ? errorClass : hintClass, "mt-2 mb-0 break-words")}
          >
            {hint}
          </p>
          {searching ? (
            <div aria-hidden="true" class="mt-2.5 flex flex-col gap-2">
              <div class="h-[52px] rounded-xl bg-line motion-safe:animate-pulse" />
              <div class="h-[52px] rounded-xl bg-line motion-safe:animate-pulse" />
            </div>
          ) : null}
          {failed ? (
            <LinkButton
              onClick={() => {
                // This button goes away while the search runs.
                inputRef.current?.focus();
                void search.refetch();
              }}
            >
              Try again
            </LinkButton>
          ) : null}
          {open ? (
            <ul
              id={`${id}-list`}
              role="listbox"
              aria-label="Games"
              tabIndex={-1}
              class="mt-2 mb-0 max-h-[340px] list-none overflow-y-auto rounded-xl border-2 border-ink bg-white p-0"
            >
              {results.map((result, index) => (
                <li
                  key={result.$id}
                  ref={index === activeIndex ? activeRef : undefined}
                  id={`${id}-option-${index}`}
                  role="option"
                  aria-selected={index === activeIndex}
                  class={cx(
                    "flex min-h-[60px] cursor-pointer items-center gap-3 border-b-2 border-line px-3.5 py-2 text-base leading-[1.3] font-semibold last:border-b-0 hover:bg-paper",
                    index === activeIndex && "bg-paper",
                  )}
                  // Keeps focus in the search field.
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(result)}
                >
                  <GameThumb game={result} class="size-11 text-[22px]" />
                  <span class="min-w-0 break-words">
                    {result.name}
                    {result.year ? (
                      <>
                        {" "}
                        <small class="block text-sm font-medium text-ink-muted">
                          {result.year}
                        </small>
                      </>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      )}
    </>
  );
}

/** Small square with the box art, or the game's first letter. */
function GameThumb({ game, class: className }: { game: GameSearchResult; class: string }) {
  return (
    <span
      aria-hidden="true"
      class={cx(
        "font-display grid shrink-0 place-items-center overflow-hidden rounded-lg border-2 border-ink font-extrabold",
        coverColor(game.$id),
        className,
      )}
    >
      {game.imageFileId ? (
        <img src={gtc.gameThumbUrl(game.imageFileId)} alt="" class="size-full object-cover" />
      ) : (
        gameInitial(game.name)
      )}
    </span>
  );
}
