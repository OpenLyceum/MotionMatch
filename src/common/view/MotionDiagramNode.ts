import { MOTION_DIAGRAM_NODE_SETTINGS } from "../../MotionMatchConstants.js";
/** Equal-time position dots that make changes in speed visible spatially. */

import type { TReadOnlyProperty } from "scenerystack/axon";
import { roundSymmetric } from "scenerystack/dot";
import { Circle, Line, Node, Rectangle, Text } from "scenerystack/scenery";
import { ArrowNode, PhetFont } from "scenerystack/scenery-phet";
import { StringManager } from "../../i18n/StringManager.js";
import MotionMatchColors from "../../MotionMatchColors.js";
import { RUN_DURATION_S, SAMPLE_PERIOD_S } from "../../MotionMatchConstants.js";
import type { MotionMatchModel } from "../model/MotionMatchModel.js";
import { LinearTransform } from "./LinearTransform.js";

const HEIGHT: number = MOTION_DIAGRAM_NODE_SETTINGS.HEIGHT;
const EDGE_INSET: number = MOTION_DIAGRAM_NODE_SETTINGS.EDGE_INSET;
const DOT_PERIOD_S = 1;
const SAMPLES_PER_DOT = roundSymmetric(DOT_PERIOD_S / SAMPLE_PERIOD_S);
const VECTOR_Y_OFFSET: number = MOTION_DIAGRAM_NODE_SETTINGS.VECTOR_Y_OFFSET;

export class MotionDiagramNode extends Node {
  private readonly disposeMotionDiagramNode: () => void;

  public constructor(
    model: MotionMatchModel,
    width: number,
    visibleProperty: TReadOnlyProperty<boolean>,
    showVelocityVectorsProperty: TReadOnlyProperty<boolean>,
  ) {
    super({ visibleProperty: visibleProperty });

    const transform = new LinearTransform(width, EDGE_INSET);
    const dots = new Node();
    const vectors = new Node({ visibleProperty: showVelocityVectorsProperty });
    const baselineY = 39;

    this.children = [
      new Rectangle(
        0,
        0,
        width,
        HEIGHT,
        MOTION_DIAGRAM_NODE_SETTINGS.CHILDREN_CORNER_X,
        MOTION_DIAGRAM_NODE_SETTINGS.CHILDREN_CORNER_Y,
        { fill: MotionMatchColors.trackColorProperty },
      ),
      new Text(StringManager.getInstance().getMotionDiagramStrings().titleStringProperty, {
        font: new PhetFont(MOTION_DIAGRAM_NODE_SETTINGS.CHILDREN_FONT_SIZE),
        fill: MotionMatchColors.textColorProperty,
        left: MOTION_DIAGRAM_NODE_SETTINGS.CHILDREN_LEFT,
        top: MOTION_DIAGRAM_NODE_SETTINGS.CHILDREN_TOP,
      }),
      new Line(EDGE_INSET, baselineY, width - EDGE_INSET, baselineY, {
        stroke: MotionMatchColors.trackMarkColorProperty,
        lineWidth: 1,
      }),
      vectors,
      dots,
    ];

    let updateFrame: number | null = null;
    const updateDots = () => {
      const allSamples = [...model.getPositionTraceSamples()];
      const lastSample = allSamples.at(-1);
      if (lastSample !== undefined && lastSample.time < RUN_DURATION_S) {
        allSamples.push({ time: RUN_DURATION_S, value: lastSample.value });
      }
      const samples = allSamples.filter((_sample, index) => index % SAMPLES_PER_DOT === 0);
      const oldDots = [...dots.children];
      dots.removeAllChildren();
      for (const dot of oldDots) {
        dot.dispose();
      }
      const oldVectors = [...vectors.children];
      vectors.removeAllChildren();
      for (const vector of oldVectors) {
        vector.dispose();
      }
      for (let i = 0; i < samples.length; i++) {
        const sample = samples[i];
        if (sample !== undefined) {
          const dotX = transform.modelToViewX(sample.value);
          const color =
            MotionMatchColors.graphPointColorProperties[i % MotionMatchColors.graphPointColorProperties.length] ??
            MotionMatchColors.traceColorProperty;
          dots.addChild(
            new Circle(MOTION_DIAGRAM_NODE_SETTINGS.UPDATE_DOTS_RADIUS, {
              centerX: dotX,
              centerY: baselineY,
              fill: color,
              stroke: MotionMatchColors.chartBackgroundColorProperty,
              lineWidth: 1,
            }),
          );
          const nextSample = samples[i + 1];
          if (nextSample !== undefined && nextSample.value !== sample.value) {
            // Keep vectors just below the dots so the displacement arrows do
            // not obscure the position samples themselves.
            vectors.addChild(
              new ArrowNode(
                dotX,
                baselineY + VECTOR_Y_OFFSET,
                transform.modelToViewX(nextSample.value),
                baselineY + VECTOR_Y_OFFSET,
                {
                  fill: color,
                  stroke: color,
                  headWidth: MOTION_DIAGRAM_NODE_SETTINGS.UPDATE_DOTS_HEAD_WIDTH,
                  headHeight: MOTION_DIAGRAM_NODE_SETTINGS.UPDATE_DOTS_HEAD_HEIGHT,
                  tailWidth: MOTION_DIAGRAM_NODE_SETTINGS.UPDATE_DOTS_TAIL_WIDTH,
                },
              ),
            );
          }
        }
      }
    };
    // Adding/removing scenery nodes can trigger bounds and visibility
    // notifications. Do that on the next animation frame instead of from
    // inside the model's traceChangedProperty notification, where synchronous
    // scene-graph work can cause a nested simulation step and reenter the
    // BooleanProperty notification.
    const scheduleUpdateDots = () => {
      if (updateFrame === null) {
        updateFrame = requestAnimationFrame(() => {
          updateFrame = null;
          updateDots();
        });
      }
    };
    model.traceChangedProperty.lazyLink(scheduleUpdateDots);
    updateDots();

    this.disposeMotionDiagramNode = () => {
      model.traceChangedProperty.unlink(scheduleUpdateDots);
      if (updateFrame !== null) {
        cancelAnimationFrame(updateFrame);
      }
    };
  }

  public override dispose(): void {
    this.disposeMotionDiagramNode();
    super.dispose();
  }
}
