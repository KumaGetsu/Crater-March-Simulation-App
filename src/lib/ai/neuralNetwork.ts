export class NeuralNetwork {
  inputs: number;
  hidden: number;
  outputs: number;
  
  weightsInputHidden: number[][];
  weightsHiddenOutput: number[][];

  constructor(inputs: number, hidden: number, outputs: number) {
    this.inputs = inputs;
    this.hidden = hidden;
    this.outputs = outputs;
    
    this.weightsInputHidden = Array(this.inputs).fill(0).map(() => Array(this.hidden).fill(0));
    this.weightsHiddenOutput = Array(this.hidden).fill(0).map(() => Array(this.outputs).fill(0));
  }

  // Set weights from a flattened genome array
  fromGenome(genome: number[]) {
    let index = 0;
    for (let i = 0; i < this.inputs; i++) {
      for (let j = 0; j < this.hidden; j++) {
        this.weightsInputHidden[i][j] = genome[index++];
      }
    }
    for (let i = 0; i < this.hidden; i++) {
      for (let j = 0; j < this.outputs; j++) {
        this.weightsHiddenOutput[i][j] = genome[index++];
      }
    }
  }

  // Get flattened genome array
  toGenome(): number[] {
    const genome: number[] = [];
    for (let i = 0; i < this.inputs; i++) {
      for (let j = 0; j < this.hidden; j++) {
        genome.push(this.weightsInputHidden[i][j]);
      }
    }
    for (let i = 0; i < this.hidden; i++) {
      for (let j = 0; j < this.outputs; j++) {
        genome.push(this.weightsHiddenOutput[i][j]);
      }
    }
    return genome;
  }

  // Activation function (Hyperbolic Tangent)
  tanh(x: number): number {
    return Math.tanh(x);
  }

  // Forward propagation
  feedForward(inputArray: number[]): number[] {
    if (inputArray.length !== this.inputs) {
      throw new Error(`Expected ${this.inputs} inputs, got ${inputArray.length}`);
    }

    // Hidden layer
    const hiddenInputs = Array(this.hidden).fill(0);
    for (let i = 0; i < this.inputs; i++) {
      for (let j = 0; j < this.hidden; j++) {
        hiddenInputs[j] += inputArray[i] * this.weightsInputHidden[i][j];
      }
    }
    
    const hiddenOutputs = hiddenInputs.map(x => this.tanh(x));

    // Output layer
    const finalInputs = Array(this.outputs).fill(0);
    for (let i = 0; i < this.hidden; i++) {
      for (let j = 0; j < this.outputs; j++) {
        finalInputs[j] += hiddenOutputs[i] * this.weightsHiddenOutput[i][j];
      }
    }

    const finalOutputs = finalInputs.map(x => this.tanh(x));
    return finalOutputs;
  }
}
