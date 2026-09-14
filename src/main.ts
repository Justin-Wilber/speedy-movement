// Speedy Movement: the page's entry. Everything else starts from the Game.
import "./ui/style.css";
import * as THREE from "three";
import { Renderer } from "./render/renderer";

// the scaffold: a renderer, a camera and a grid to stand on, turning slowly until there is a body to put there
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fb7d8);
scene.add(new THREE.GridHelper(200, 200, 0x3b4252, 0x5b6272), new THREE.HemisphereLight(0xdde8ff, 0x6d6570, 1.2));
const camera = new THREE.PerspectiveCamera(80, window.innerWidth / window.innerHeight, 0.03, 1000);
const renderer = new Renderer(document.getElementById("game") as HTMLCanvasElement, scene, camera);
const loop = (t: number) => {
  camera.position.set(Math.sin(t / 4000) * 12, 1.7, Math.cos(t / 4000) * 12);
  camera.lookAt(0, 1, 0);
  renderer.render();
  requestAnimationFrame(loop);
};
requestAnimationFrame(loop);
