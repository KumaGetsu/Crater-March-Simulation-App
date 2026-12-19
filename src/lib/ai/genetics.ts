import { Dino } from '../../types';

export class GeneticsEngine {
  static readonly INPUT_NODES = 15;
  static readonly HIDDEN_NODES = 8;
  static readonly OUTPUT_NODES = 4;
  static readonly GENOME_LENGTH = (GeneticsEngine.INPUT_NODES * GeneticsEngine.HIDDEN_NODES) + (GeneticsEngine.HIDDEN_NODES * GeneticsEngine.OUTPUT_NODES);
  
  static readonly MUTATION_RATE = 0.05; // 5% chance
  static readonly MUTATION_SIGMA = 0.05; // Gaussian std dev

  // Generate a random genome
  static generateRandomGenome(): number[] {
    const genome: number[] = [];
    for (let i = 0; i < this.GENOME_LENGTH; i++) {
      genome.push((Math.random() * 2) - 1); // Range [-1.0, 1.0]
    }
    return genome;
  }

  // Gaussian random number generator
  static randomGaussian(mean: number = 0, stdev: number = 1): number {
    const u = 1 - Math.random(); 
    const v = Math.random();
    const z = Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
    return z * stdev + mean;
  }

  // Uniform Crossover
  static crossover(parentA: number[], parentB: number[]): number[] {
    const child: number[] = [];
    for (let i = 0; i < this.GENOME_LENGTH; i++) {
      child.push(Math.random() > 0.5 ? parentA[i] : parentB[i]);
    }
    return child;
  }

  // Gaussian Mutation
  static mutate(genome: number[]): number[] {
    return genome.map(weight => {
      if (Math.random() < this.MUTATION_RATE) {
        let mutated = weight + this.randomGaussian(0, this.MUTATION_SIGMA);
        // Clamp between -1 and 1 (optional depending on weight constraints, let's limit to -2, 2 for some leeway)
        return Math.max(-2.0, Math.min(2.0, mutated));
      }
      return weight;
    });
  }

  // Calculate Fitness (T_survived, Calories, Formation, Offspring, Damage)
  static calculateFitness(dino: Dino, ticksSurvived: number, caloriesIngested: number, timeInFormation: number, offspringCount: number, damageSustained: number): number {
    const w1 = 1.0;
    const w2 = 0.5;
    const w3 = 0.2;
    const w4 = 2.0;
    const w5 = -1.0;
    
    let fitness = (w1 * ticksSurvived) + (w2 * caloriesIngested) + (w3 * timeInFormation) + (w4 * offspringCount) + (w5 * damageSustained);
    return Math.max(0, fitness);
  }

  // Breed next generation from top performers
  static breedNextGeneration(populationGenomes: number[][], fitnessScores: number[]): number[][] {
    if (populationGenomes.length === 0) return [];
    
    // Sort by fitness
    const paired = populationGenomes.map((genome, i) => ({ genome, fitness: fitnessScores[i] }));
    paired.sort((a, b) => b.fitness - a.fitness);
    
    const nextGeneration: number[][] = [];
    const populationSize = populationGenomes.length;
    
    // Elitism: Top 20% advance intact
    const eliteCount = Math.floor(populationSize * 0.2);
    for (let i = 0; i < eliteCount; i++) {
      nextGeneration.push([...paired[i].genome]);
    }
    
    // Remainder populate through crossover & mutation
    while (nextGeneration.length < populationSize) {
      // Pick two random parents from the top 50%
      const parentAIndex = Math.floor(Math.random() * (populationSize / 2));
      const parentBIndex = Math.floor(Math.random() * (populationSize / 2));
      
      const parentA = paired[parentAIndex].genome;
      const parentB = paired[parentBIndex].genome;
      
      let child = this.crossover(parentA, parentB);
      child = this.mutate(child);
      
      nextGeneration.push(child);
    }
    
    return nextGeneration;
  }
}
