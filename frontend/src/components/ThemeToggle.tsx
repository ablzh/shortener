import { MoonIcon, SunIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { toggleTheme, useResolvedTheme } from "@/lib/theme";

export function ThemeToggle() {
  const theme = useResolvedTheme();
  const nextLabel =
    theme === "dark" ? "Switch to light mode" : "Switch to dark mode";

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={toggleTheme}
          aria-label={nextLabel}
          className="size-10 sm:size-9 text-muted-foreground hover:text-foreground"
        >
          {theme === "dark" ? (
            <SunIcon className="size-4" aria-hidden="true" />
          ) : (
            <MoonIcon className="size-4" aria-hidden="true" />
          )}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{nextLabel}</TooltipContent>
    </Tooltip>
  );
}
