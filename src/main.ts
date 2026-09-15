// Speedy Movement: the page's entry. Everything else starts from the Game.
import "./ui/style.css";
import { Game } from "./game/game";

const canvas = document.getElementById("game") as HTMLCanvasElement;
const hud = document.getElementById("hud") as HTMLCanvasElement | null;
const ui = document.getElementById("ui");
const game = new Game(canvas, hud, ui);
game.start();

// a handle for the browser console and the screenshot tool: the player, the scene and the camera
(window as unknown as { speedy: Game }).speedy = game;
